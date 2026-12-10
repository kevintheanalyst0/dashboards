// Builds the dashboard from clean rows and goals. Shared by the app and by the saved single-file copy, so both show
// exactly the same thing.
import { Dataset } from "../kit/src/core/dataset.js";
import { Engine } from "../kit/src/core/engine.js";
import { decodeState } from "../kit/src/core/hashstate.js";
import { Dashboard } from "../kit/src/ui/dashboard.js";
import { Button } from "../kit/src/ui/components.js";
import { periodPresets } from "../src/goals.js";
import { periodBar, salesKpi, goalKpi, monthGoalChart, dailyChart, branchGoalTable, rankTable, weekdayChart } from "./widgets.js";

const sum = { op: "sum", column: "amount" };
const MONEY = "money";

/** Which optional columns this file actually has. */
export function detect(rows) {
  const has = {};
  for (const k of ["branch", "category", "product", "seller", "quantity", "order"]) has[k] = rows.some((r) => r[k] !== undefined && r[k] !== null && r[k] !== "");
  return has;
}

export function makeEngine(rows, has) {
  const schema = [{ name: "date", type: "date" }, { name: "amount", type: "number" }];
  for (const k of ["branch", "category", "product", "seller", "order"]) if (has[k]) schema.push({ name: k, type: "text" });
  if (has.quantity) schema.push({ name: "quantity", type: "number" });
  const ds = Dataset.fromRecords(rows, schema);
  ds.derive("month", "date", "month").derive("weekday", "date", "weekday");
  return new Engine(ds);
}

function pagesFor(ctx, has) {
  const hasOrder = has.order;
  const kpis = [
    salesKpi(ctx),
    goalKpi(ctx),
    hasOrder ? { type: "kpi", span: 3, label: "Pedidos", measure: { op: "distinct", column: "order" }, format: "int" } : { type: "kpi", span: 3, label: "Ventas registradas", measure: { op: "count" }, format: "int" },
    hasOrder
      ? { type: "kpi", span: 3, label: "Ticket promedio", format: MONEY, compute: (e) => { const t = e.totals([{ name: "s", ...sum }, { name: "o", op: "distinct", column: "order" }]); return t.o ? t.s / t.o : null; } }
      : has.quantity ? { type: "kpi", span: 3, label: "Unidades vendidas", measure: { op: "sum", column: "quantity" }, format: "int" } : { type: "kpi", span: 3, label: "Venta promedio", measure: { op: "avg", column: "amount" }, format: MONEY },
  ];
  const summary = [periodBar(ctx), ...kpis, dailyChart(ctx, { span: has.category ? 8 : 12 })];
  if (has.category) summary.push({ type: "chart", span: 4, kind: "donut", title: "Por categoría", dim: "category", measure: sum, format: MONEY });
  summary.push(monthGoalChart(ctx, { span: has.branch ? 8 : 12 }));
  if (has.branch) summary.push({ type: "chart", span: 4, kind: "hbar", title: "Por sucursal", dim: "branch", measure: sum, format: MONEY });

  const pages = [{ id: "resumen", title: "Resumen", widgets: summary }];
  if (has.product || has.category) {
    const w = [];
    if (has.category) w.push({ type: "chart", span: has.product ? 4 : 12, kind: has.product ? "donut" : "hbar", title: "Ventas por categoría", dim: "category", measure: sum, format: MONEY });
    if (has.product) w.push({ type: "chart", span: has.category ? 8 : 12, kind: "hbar", title: "Productos que más venden", dim: "product", measure: sum, format: MONEY, limit: 12 });
    if (has.product && has.quantity) w.push({ type: "chart", span: 12, kind: "hbar", title: "Productos por unidades vendidas", dim: "product", measure: { op: "sum", column: "quantity" }, format: "int", limit: 12 });
    pages.push({ id: "productos", title: "Productos", widgets: w });
  }
  if (has.branch) pages.push({ id: "sucursales", title: "Sucursales", widgets: [
    branchGoalTable(ctx),
    { type: "chart", span: 6, kind: "hbar", title: "Ventas por sucursal", dim: "branch", measure: sum, format: MONEY },
    weekdayChart(ctx, { span: 6 }),
  ] });
  if (has.seller) pages.push({ id: "vendedores", title: "Vendedores", widgets: [
    rankTable(ctx, { title: "Cómo va cada vendedor", dim: "seller", label: "Vendedor", hasOrder }),
    { type: "chart", span: 8, kind: "hbar", title: "Ventas por vendedor", dim: "seller", measure: sum, format: MONEY },
    weekdayChart(ctx, { span: 4 }),
  ] });
  const cols = [{ key: "date", label: "Fecha", type: "date" }];
  if (has.order) cols.push({ key: "order", label: "Folio" });
  if (has.branch) cols.push({ key: "branch", label: "Sucursal" });
  if (has.category) cols.push({ key: "category", label: "Categoría" });
  if (has.product) cols.push({ key: "product", label: "Producto" });
  if (has.seller) cols.push({ key: "seller", label: "Vendedor" });
  if (has.quantity) cols.push({ key: "quantity", label: "Cant.", type: "number", format: "int" });
  cols.push({ key: "amount", label: "Importe", type: "money", format: "money2" });
  pages.push({ id: "detalle", title: "Detalle", widgets: [{ type: "table", span: 12, title: "Líneas de venta", pageSize: 20, columns: cols }] });
  return pages;
}

/**
 * Show the dashboard. mode "app": can change the file, add goals, save a copy. mode "viewer": the saved single file.
 * state: {page, filters} to start from (the saved copy opens on the view it was saved from).
 */
export function startDashboard({ root, rows, goals, sourceName, mode = "app", brand = "Cuadra", vendorBase = "", handlers = {}, notes = [] }) {
  const has = detect(rows);
  const engine = makeEngine(rows, has);
  const ext = engine.extent("date");
  const extent = { min: ext.min, max: ext.max };
  const ctx = { engine, goals, asOf: extent.max, extent, has, onAddGoals: handlers.onAddGoals };

  const slicers = [{ type: "dateRange", column: "date", label: "Fechas" }];
  if (has.branch) slicers.push({ column: "branch", label: "Sucursal" });
  if (has.category) slicers.push({ column: "category", label: "Categoría" });
  if (has.seller) slicers.push({ column: "seller", label: "Vendedor" });

  // the first view answers "how am I doing now?": this month, unless the address already carries a view
  const restored = decodeState(location.hash);
  if (!(restored && restored.filters)) { const mes = periodPresets(extent)[0]; engine.setRange("date", mes.from, mes.to); }

  const dashboard = new Dashboard({
    root, engine, brand, title: `Cómo voy · ${sourceName}`, vendorBase, exportName: "ventas", pages: pagesFor(ctx, has), slicers,
    onChangeFile: mode === "app" ? handlers.onChangeFile : undefined,
  });
  window.__engine = engine; window.__dashboard = dashboard; window.__ctx = ctx;
  dashboard.mount();

  // extras in the header: save a copy, add goals; and the notes about the file
  const inner = root.querySelector(".kit-header-inner");
  const share = [...inner.querySelectorAll("button")].find((b) => b.textContent === "Compartir");
  if (mode === "app" && handlers.onSave) share.before(Button({ label: "Guardar", small: true, title: "Guardar este tablero como un solo archivo para mandarlo por correo o chat", onClick: handlers.onSave }));
  if (mode === "viewer") {
    const strip = () => root.querySelectorAll(".kit-table-tools .kit-btn").forEach((b) => { if (/Excel/.test(b.textContent)) b.remove(); });
    const show = dashboard.showPage.bind(dashboard);
    dashboard.showPage = (...a) => { show(...a); strip(); };
    strip();
  }
  if (notes.length) {
    const main = root.querySelector(".kit-main");
    const box = document.createElement("div");
    box.className = "db-notes";
    for (const n of notes) {
      const el = document.createElement("div");
      el.className = `kit-banner ${n.kind || "info"}`;
      el.append(n.text);
      if (n.action) el.append(Object.assign(Button({ label: n.action.label, small: true, onClick: n.action.run })));
      box.append(el);
    }
    main.prepend(box);
  }
  return dashboard;
}
