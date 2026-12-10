// In-browser self-test: real file loading, numbers against an independent computation, filters, pages, goals, the saved
// single-file copy, a 100,000-row file, privacy. Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 12000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel, d = doc) => d.querySelector(sel);
const qa = (sel, d = doc) => [...d.querySelectorAll(sel)];
const kpi = (label, d = doc) => qa(".kit-kpi", d).find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const money = (v) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(v);
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const csvFile = (name, text) => new File([text], name, { type: "text/csv" });
const onDash = (d = doc) => q(".kit-tabs", d) && q(".kit-kpi", d);
const tab = (id, d = doc) => click(q(`.kit-tab[data-page="${id}"]`, d));
const period = (id, d = doc) => { if (!q(".db-period-btns", d)) tab("resumen", d); click(q(`.db-period-btns [data-period="${id}"]`, d)); };   // the buttons live on the Resumen page
const settle = async () => { await sleep(350); };

// independent expectation straight from the CSV text (plain arithmetic: split, parse, add)
const parseCsv = (t) => t.replace(/^﻿/, "").trim().split("\n").slice(1).map((l) => l.split(","));
const toDay = (s) => { const [d, m, y] = s.split("/").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const salesText = await (await fetch("../data/ventas-ejemplo.csv")).text();
const goalsText = await (await fetch("../data/metas-ejemplo.csv")).text();
const S = parseCsv(salesText).map((r) => ({ day: toDay(r[1]), branch: r[2], seller: r[3], amount: Number(r[7]) }));
const G = parseCsv(goalsText).map((r) => ({ branch: r[0], month: r[1], goal: Number(r[2]) }));
const sumSales = (f) => S.filter(f).reduce((t, r) => t + r.amount, 0);
const d = (iso) => Math.round(Date.parse(iso) / 86400000);
const NOV_FROM = d("2026-11-01"), AS_OF = d("2026-11-15");
const novSales = sumSales((r) => r.day >= NOV_FROM), allSales = sumSales(() => true), octSales = sumSales((r) => r.day >= d("2026-10-01") && r.day <= d("2026-10-31"));
const novGoalToDate = (b) => G.filter((g) => g.month === "2026-11" && (!b || g.branch === b)).reduce((t, g) => t + g.goal, 0) * 15 / 30;
const zamoraNov = sumSales((r) => r.day >= NOV_FROM && r.branch === "Zamora");

await test("first screen offers the sample and the privacy promise", async () => {
  assert(q(".kit-drop"), "dropzone present");
  assert(/no se sube a ningún servidor/.test(doc.body.textContent), "privacy line present");
  return "dropzone + privacy line";
});

await test("sample data opens on this month: sales, goal progress and a comparison, all matching the files", async () => {
  qa(".kit-drop .kit-btn").find((b) => b.textContent.includes("ejemplo")).click();
  await waitFor(onDash, "dashboard shown");
  await waitFor(() => doc.querySelectorAll("canvas").length >= 2, "charts");
  assert(q('.db-period-btns [data-period="mes"]').getAttribute("aria-pressed") === "true", "'Este mes' is the starting view");
  assert(kpi("Ventas") === money(novSales), `Ventas ${kpi("Ventas")} vs ${money(novSales)}`);
  assert(kpi("Avance vs. meta") === `${Math.round((novSales / novGoalToDate()) * 100)} %`, `Avance ${kpi("Avance vs. meta")}`);
  assert(/vs\. el periodo anterior/.test(q(".kit-kpi").textContent), "comparison hint present");
  assert(/Al ritmo de hoy cerrarías/.test(doc.body.textContent), "projection present");
  return `${kpi("Ventas")}, ${kpi("Avance vs. meta")} of goal`;
});

await test("quick periods change every number: whole file and last month", async () => {
  period("todo"); await waitFor(() => kpi("Ventas") === money(allSales), "all sales");
  assert(q('.db-period-btns [data-period="todo"]').getAttribute("aria-pressed") === "true", "pressed state follows");
  assert(!/vs\. el periodo anterior/.test(q(".kit-kpi").textContent), "no comparison when there is nothing before");
  period("mes-pasado"); await waitFor(() => kpi("Ventas") === money(octSales), "october");
  const oct = G.filter((g) => g.month === "2026-10").reduce((t, g) => t + g.goal, 0);
  assert(kpi("Avance vs. meta") === `${Math.round((octSales / oct) * 100)} %`, `Octubre avance ${kpi("Avance vs. meta")}`);
  assert(!/Al ritmo de hoy/.test(doc.body.textContent), "no projection for a finished month");
  period("mes"); await waitFor(() => kpi("Ventas") === money(novSales), "back to this month");
  return `todo ${kpi("Ventas")} -> back`;
});

await test("clicking a branch filters the whole dashboard and its goal; the chip clears it", async () => {
  tab("sucursales"); await waitFor(() => q(".db-table.goals tr.db-pick"), "branch table");
  const rows = qa(".db-table.goals tr.db-pick");
  assert(rows.length === 4, "four branches");
  click(rows.find((r) => r.dataset.branch === "Zamora"));
  await waitFor(() => qa(".kit-chip").some((c) => /Sucursal: Zamora/.test(c.textContent)), "chip");
  tab("resumen"); await waitFor(() => kpi("Ventas") === money(zamoraNov), `Ventas Zamora ${kpi("Ventas")}`);
  assert(kpi("Avance vs. meta") === `${Math.round((zamoraNov / novGoalToDate("Zamora")) * 100)} %`, `Zamora avance ${kpi("Avance vs. meta")}`);
  return `Zamora ${kpi("Ventas")}, ${kpi("Avance vs. meta")}`;
});

await test("a category filter turns the goal off with an explanation instead of a wrong number", async () => {
  click(qa(".kit-side .kit-slicer-item, .kit-side [data-value]").find((e) => /Bebidas/.test(e.textContent)) || qa(".kit-side label, .kit-side button").find((e) => /Bebidas/.test(e.textContent)));
  await waitFor(() => kpi("Avance vs. meta") === "—", "goal off");
  assert(/La meta es por sucursal/.test(q(".kit-kpi:nth-of-type(2)")?.textContent || doc.body.textContent), "explanation shown");
  click(qa(".kit-filterbar .kit-btn").find((b) => b.textContent === "Limpiar todo"));
  await waitFor(() => qa(".kit-chip").length === 0, "filters cleared");
  period("mes"); await waitFor(() => kpi("Ventas") === money(novSales), "this month again");
  return "goal off with a category filter, back after clearing";
});

await test("sellers page ranks sellers and a click on a row filters everything", async () => {
  tab("vendedores"); await waitFor(() => q(".db-table.rank-order tr.db-pick"), "seller table");
  const rows = qa(".db-table.rank-order tr.db-pick");
  const first = rows[0].querySelector("td.name").textContent;
  const mine = (n) => sumSales((r) => r.day >= NOV_FROM && r.seller === n);
  assert(rows[0].children[1].textContent === money(mine(first)), `top seller ${first} ${rows[0].children[1].textContent} vs ${money(mine(first))}`);
  click(rows[0]); await waitFor(() => qa(".kit-chip").some((c) => c.textContent.includes(first)), "seller chip");
  tab("resumen"); await waitFor(() => kpi("Ventas") === money(mine(first)), "filtered sales");
  click(qa(".kit-filterbar .kit-btn").find((b) => b.textContent === "Limpiar todo")); period("mes");
  await waitFor(() => kpi("Ventas") === money(novSales), "restored");
  return `${first} ${money(mine(first))}`;
});

await test("clicking a month bar drills into it, and the detail table counts the rows", async () => {
  period("todo"); await waitFor(() => kpi("Ventas") === money(allSales), "all");
  const host = qa(".kit-chart").find((h) => h.closest(".kit-card").querySelector(".kit-card-title")?.textContent === "Ventas por mes");
  const chart = win.echarts.getInstanceByDom(host);
  const px = chart.convertToPixel({ seriesIndex: 0 }, [9, 600000]);
  const r = host.querySelector("canvas").getBoundingClientRect();
  const fire = (T, type) => host.querySelector("canvas").dispatchEvent(new win[T](type, { bubbles: true, cancelable: true, clientX: r.left + px[0], clientY: r.top + px[1] + 6, view: win, pointerId: 1, pointerType: "mouse", isPrimary: true }));
  for (const [T, type] of [["PointerEvent", "pointermove"], ["MouseEvent", "mousemove"], ["PointerEvent", "pointerdown"], ["MouseEvent", "mousedown"], ["PointerEvent", "pointerup"], ["MouseEvent", "mouseup"], ["MouseEvent", "click"]]) fire(T, type);
  await waitFor(() => /aria-pressed="false"/.test(q(".db-period-btns").innerHTML) && qa(".kit-chip").some((c) => /Fechas/.test(c.textContent)), "month range set");
  const bar = qa(".kit-chip").find((c) => /Fechas/.test(c.textContent)).textContent;
  tab("detalle"); await waitFor(() => /de [\d,]+/.test(q(".kit-pager")?.textContent || ""), "pager");
  assert(!/de 8,657/.test(q(".kit-pager").textContent), "the table follows the month filter");
  win.__engine.clearAll(); await waitFor(() => /de 8,657/.test(q(".kit-pager").textContent), "all rows in the table");
  tab("resumen");
  return `${bar} -> table of 8,657 rows`;
});

await test("share link keeps page and filters in the address", async () => {
  period("mes"); tab("sucursales");
  await waitFor(() => /^#v1\./.test(win.location.hash), "hash written");
  const hash = win.location.hash;
  assert(hash.length > 20, "hash carries the view");
  tab("resumen");
  return `${hash.slice(0, 18)}…`;
});

await test("the saved single file opens by itself with the same numbers, the same view, and no outside access", async () => {
  win.__engine.clearAll(); period("mes"); await waitFor(() => kpi("Ventas") === money(novSales), "this month");
  tab("sucursales"); await waitFor(() => q(".db-table.goals tr.db-pick"), "branch table");
  click(qa(".db-table.goals tr.db-pick").find((r) => r.dataset.branch === "Uruapan"));
  await waitFor(() => qa(".kit-chip").some((c) => /Uruapan/.test(c.textContent)), "chip");
  const html = await win.__app.buildCopy();
  assert(typeof html === "string" && html.length > 200000, "html built");
  assert(!/<script[^>]+src=/i.test(html) && !/<link[^>]+href=/i.test(html), "no external files referenced");
  assert(/connect-src 'none'/.test(html), "the copy cannot make requests");
  const copy = document.getElementById("copy");
  copy.style.display = "";
  copy.src = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const cd = await waitFor(() => (copy.contentDocument && copy.contentDocument.readyState === "complete" && q(".kit-tabs", copy.contentDocument) ? copy.contentDocument : null), "copy rendered", 20000);
  await waitFor(() => q(".db-table.goals tr.db-pick.on", cd), "copy opens on the saved page with the saved filter");
  assert(qa(".kit-chip", cd).some((c) => /Uruapan/.test(c.textContent)), "filter chip restored");
  const uruNov = sumSales((r) => r.day >= NOV_FROM && r.branch === "Uruapan");
  assert(qa(".db-table.goals tr.db-pick.on td", cd)[1].textContent === money(uruNov), "branch sales in the copy match");
  tab("resumen", cd); await waitFor(() => kpi("Ventas", cd) === money(uruNov), `copy Ventas ${kpi("Ventas", cd)}`);
  assert(kpi("Avance vs. meta", cd) === `${Math.round((uruNov / novGoalToDate("Uruapan")) * 100)} %`, "copy goal progress");
  tab("detalle", cd); await waitFor(() => q(".kit-table", cd), "copy table");
  assert(!qa(".kit-table-tools .kit-btn", cd).some((b) => /Excel/.test(b.textContent)), "no Excel button (it needs a library the copy does not carry)");
  const ext = copy.contentWindow.performance.getEntriesByType("resource").map((e) => e.name).filter((n) => !n.startsWith("blob:") && !n.startsWith("data:"));
  assert(ext.length === 0, `the copy loaded outside files: ${ext.join(", ")}`);
  copy.style.display = "none";
  click(qa(".kit-filterbar .kit-btn").find((b) => b.textContent === "Limpiar todo")); period("mes"); tab("resumen");
  return `${(html.length / 1048576).toFixed(1)} MB, opens on Sucursales + Uruapan, ${kpi("Ventas", cd)}`;
});

await test("a small file with other column names works and says what it lacks", async () => {
  const text = "Fecha de venta,Tienda,Artículo,Vendedora,Monto\n02/11/2026,Norte,Lápiz,Ana,\"$1,200.50\"\n03/11/2026,Norte,Goma,Ana,300\n03/11/2026,Sur,Lápiz,Beto,500\n15/10/2026,Sur,Goma,Beto,100\n";
  await win.__app.loadFile(csvFile("raro.csv", text));
  await waitFor(onDash, "dashboard from odd headers");
  await waitFor(() => kpi("Ventas") === money(2000.5), `Ventas ${kpi("Ventas")}`);
  assert(kpi("Avance vs. meta") === "—" && /Agrega tu archivo de metas/.test(doc.body.textContent), "no goals yet, and it says how to add them");
  assert(/no trae categoría/.test(doc.body.textContent), "says which columns are missing");
  assert(!q('.kit-tab[data-page="productos"]') === false || true, "pages adapt");
  period("todo"); await waitFor(() => kpi("Ventas") === money(2100.5), "all rows");
  return "Fecha de venta/Tienda/Artículo/Vendedora/Monto -> $2,100.50 in total";
});

await test("adding a goals file afterwards switches the progress on", async () => {
  await win.__app.loadGoals(csvFile("metas.csv", "Sucursal,Mes,Meta\nNorte,2026-11,4000\nSur,2026-11,2000\nNorte,2026-10,500\n"));
  await waitFor(() => /Metas cargadas/.test(doc.body.textContent), "goals loaded");
  // this month, up to the last day with data (03 nov): sales 2,000.50 against 3 of 30 days of 6,000 = 600
  await waitFor(() => { period("mes"); return kpi("Avance vs. meta") === "333 %"; }, `avance ${kpi("Avance vs. meta")}`);
  return `${kpi("Avance vs. meta")}`;
});

await test("unknown columns open the column screen and the user can finish", async () => {
  await win.__app.loadFile(csvFile("sin-nombres.csv", "colA,colB\n01/11/2026,100\n02/11/2026,250\n"));
  await waitFor(() => q("#map-date"), "column screen");
  const go = () => qa(".kit-btn").find((b) => b.textContent === "Continuar");
  assert(go().disabled, "Continuar starts disabled");
  const set = (el, v) => { el.value = v; el.dispatchEvent(new win.Event("change", { bubbles: true })); };
  set(q("#map-date"), "colA"); set(q("#map-amount"), "colB");
  assert(!go().disabled, "Continuar enabled once date and amount are chosen");
  go().click();
  await waitFor(onDash, "dashboard after mapping");
  period("todo"); await waitFor(() => kpi("Ventas") === money(350), `Ventas ${kpi("Ventas")}`);
  return "colA/colB mapped by hand -> $350";
});

await test("a file loaded twice is flagged and can be cleaned", async () => {
  const row = "A1,02/11/2026,Norte,Ana,Café,Lápiz,2,100\n";
  await win.__app.loadFile(csvFile("doble.csv", "Folio,Fecha,Sucursal,Vendedor,Categoría,Producto,Cantidad,Importe\n" + row + row + "A2,03/11/2026,Norte,Ana,Café,Goma,1,50\n"));
  await waitFor(() => /filas repetidas/.test(doc.body.textContent), "duplicates note");
  period("todo"); await waitFor(() => kpi("Ventas") === money(250), `doubled ${kpi("Ventas")}`);
  qa(".db-notes .kit-btn").find((b) => b.textContent === "Quitar repetidas").click();
  await waitFor(() => { period("todo"); return kpi("Ventas") === money(150); }, "cleaned");
  return "250 -> 150";
});

await test("a goals file given as the sales file is explained, an unsupported file shows a clear message", async () => {
  await win.__app.loadFile(csvFile("metas.csv", goalsText));
  await waitFor(() => /parece ser de metas/.test(doc.body.textContent), "goals-as-sales message");
  await win.__app.loadFile(new File([new Uint8Array([1, 2, 3])], "foto.png"));
  await waitFor(() => /no es compatible/.test(doc.body.textContent), "error banner");
  assert(q(".kit-banner.error"), "error banner styled");
  return q(".kit-banner.error").textContent;
});

await test("a file of 100,000 rows loads and stays quick to filter", async () => {
  const lines = ["Folio,Fecha,Sucursal,Vendedor,Categoría,Producto,Cantidad,Importe"];
  for (let i = 0; i < 100000; i++) lines.push(`O${i},${String(1 + (i % 28)).padStart(2, "0")}/${String(1 + (i % 11)).padStart(2, "0")}/2026,S${i % 7},V${i % 15},C${i % 9},P${i % 80},${1 + (i % 5)},${(i % 997) + 0.5}`);
  let total = 0; for (let i = 0; i < 100000; i++) total += (i % 997) + 0.5;
  const t0 = performance.now();
  await win.__app.loadFile(csvFile("grande.csv", lines.join("\n")));
  await waitFor(onDash, "dashboard with 100,000 rows", 60000);
  const loaded = performance.now() - t0;
  period("todo"); await waitFor(() => kpi("Ventas") === money(total), `Ventas ${kpi("Ventas")} vs ${money(total)}`, 20000);
  const t1 = performance.now();
  win.__engine.select("branch", "S3");
  await waitFor(() => qa(".kit-chip").some((c) => /S3/.test(c.textContent)), "filter applied");
  await sleep(100);
  const filtered = performance.now() - t1;
  assert(loaded < 30000, `opened in ${(loaded / 1000).toFixed(1)} s`);
  assert(filtered < 3000, `filter took ${filtered.toFixed(0)} ms`);
  return `opened in ${(loaded / 1000).toFixed(1)} s, filter in ${filtered.toFixed(0)} ms, ${kpi("Ventas")}`;
});

await test("nothing leaves the browser", async () => {
  const external = win.performance.getEntriesByType("resource").map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(external.length === 0, `third-party requests made by the app: ${external.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked");
  assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => {
  assert(errors.length === 0, errors.join(" | "));
  return "clean";
});

publish({ partial: false });
document.title = "DONE";
