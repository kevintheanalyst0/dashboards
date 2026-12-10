// Cómo voy: drop the sales file (and, if you have them, the goals), explore. Everything runs in the browser.
import { clear, Loading, parseFile } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError } from "../kit/src/core/index.js";
import { SALES_FIELDS, autoMapSales, autoMapGoals, mappingIsValid, looksLikeGoals, prepareSales, prepareGoals, countDuplicates, removeDuplicates } from "../src/index.js";
import { startDashboard } from "./build.js";
import { renderIntake, renderMapping } from "./view.js";
import { saveCopy } from "./save.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const app = document.getElementById("app");
const state = { headers: [], records: [], fileName: "", mapping: null, goals: [], goalsName: "", dedupe: false, flash: null, dashboard: null };

const bestTable = (tables) => [...tables].sort((a, b) => autoMapSales(a.headers).missingRequired.length - autoMapSales(b.headers).missingRequired.length || b.rows.length - a.rows.length)[0];
const plural = (n, one, many) => (n === 1 ? one : many);
const num = (n) => n.toLocaleString("es-MX");

function reset() { state.dashboard?.destroy?.(); Object.assign(state, { headers: [], records: [], fileName: "", mapping: null, goals: [], goalsName: "", dedupe: false, flash: null, dashboard: null }); }

function showIntake(message) {
  state.dashboard?.destroy?.(); state.dashboard = null;
  history.replaceState(null, "", location.pathname + location.search);
  renderIntake(app, { brand: BRAND, message, onFile: loadSales, onSample: loadSample });
}

async function loadSales(file) {
  clear(app); app.append(Loading("Leyendo tu archivo…"));
  try {
    const parsed = await parseFile(file, { vendorBase: VENDOR });
    const table = bestTable(parsed.tables);
    if (looksLikeGoals(table.headers)) { showIntake({ kind: "error", text: "Este archivo parece ser de metas (sucursal, mes y meta). Primero carga el de ventas; las metas se agregan después, dentro del tablero." }); return; }
    ingest({ name: file.name, table });
  } catch (err) {
    showIntake({ kind: "error", text: err instanceof IntakeError ? err.message : "No pudimos leer el archivo. Inténtalo con otro." });
  }
}

function ingest({ name, table }, goalsTable) {
  reset();
  state.headers = table.headers; state.records = toRecords(table); state.fileName = name;
  state.mapping = autoMapSales(table.headers).mapping;
  if (goalsTable) applyGoals(goalsTable.name, goalsTable.table, { quiet: true });
  history.replaceState(null, "", location.pathname + location.search);
  if (!mappingIsValid(SALES_FIELDS, state.mapping) || new URLSearchParams(location.search).has("mapping")) showMapping(); else showDashboard();
}

function applyGoals(name, table, { quiet = false } = {}) {
  const { mapping, missingRequired } = autoMapGoals(table.headers);
  if (missingRequired.length) { state.flash = { kind: "error", text: `Al archivo de metas le faltan estas columnas: ${missingRequired.join(", ")}. Necesita una columna de sucursal, una de mes y una de meta.` }; return false; }
  const { goals, dropped } = prepareGoals(toRecords(table), mapping);
  if (!goals.length) { state.flash = { kind: "error", text: "No encontramos metas válidas en ese archivo. Revisa que cada fila tenga sucursal, mes y un importe." }; return false; }
  state.goals = goals; state.goalsName = name;
  if (!quiet) state.flash = { kind: "ok", text: `Metas cargadas: ${num(goals.length)} ${plural(goals.length, "meta", "metas")}${dropped ? ` (${num(dropped)} filas se omitieron por estar incompletas)` : ""}.` };
  return true;
}

async function loadSample() {
  clear(app); app.append(Loading("Cargando datos de ejemplo…"));
  try {
    const get = async (f) => parseBuffer(new Uint8Array(await (await fetch(`data/${f}`)).arrayBuffer()), f).tables[0];
    const [sales, goals] = await Promise.all([get("ventas-ejemplo.csv"), get("metas-ejemplo.csv")]);
    ingest({ name: "datos de ejemplo", table: sales }, { name: "metas de ejemplo", table: goals });
  } catch {
    showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." });
  }
}

function showMapping(message) {
  state.dashboard?.destroy?.(); state.dashboard = null;
  renderMapping(app, {
    brand: BRAND, headers: state.headers, mapping: state.mapping || {}, fields: SALES_FIELDS, message,
    previewRows: state.records.slice(0, 4).map((r) => state.headers.map((hd) => r[hd])),
    onConfirm: (mapping) => { state.mapping = mapping; showDashboard(); },
    onCancel: () => { reset(); showIntake(); },
  });
}

const goalsInput = Object.assign(document.createElement("input"), { type: "file", accept: ".xlsx,.xls,.csv,.txt", hidden: true });
goalsInput.addEventListener("change", async () => {
  const file = goalsInput.files[0]; goalsInput.value = "";
  if (!file) return;
  try {
    const parsed = await parseFile(file, { vendorBase: VENDOR });
    const table = [...parsed.tables].sort((a, b) => autoMapGoals(a.headers).missingRequired.length - autoMapGoals(b.headers).missingRequired.length)[0];
    const hash = location.hash;
    applyGoals(file.name, table);
    showDashboard(hash);
  } catch (err) {
    state.flash = { kind: "error", text: err instanceof IntakeError ? err.message : "No pudimos leer el archivo de metas." }; showDashboard(location.hash);
  }
});
document.body.append(goalsInput);

function showDashboard(keepHash = "") {
  state.dashboard?.destroy?.();
  const { rows, dropped } = prepareSales(state.records, state.mapping);
  if (rows.length === 0) { showMapping({ kind: "error", text: "No encontramos filas con una fecha y un importe válidos. Revisa que elegiste bien las columnas." }); return; }
  const hasKey = !!(state.mapping.order || state.mapping.product);
  const dupes = hasKey ? countDuplicates(rows) : 0;
  const use = state.dedupe ? removeDuplicates(rows) : rows;

  const notes = [];
  if (state.flash) { notes.push(state.flash); state.flash = null; }
  if (dropped > 0) notes.push({ kind: "info", text: `${num(dropped)} ${plural(dropped, "fila se omitió", "filas se omitieron")} porque no tenían una fecha o un importe válidos.` });
  if (dupes > 0 && !state.dedupe) notes.push({ kind: "info", text: `Hay ${num(dupes)} filas repetidas. Si cargaste dos veces el mismo archivo, las ventas saldrían duplicadas.`, action: { label: "Quitar repetidas", run: () => { state.dedupe = true; showDashboard(location.hash); } } });
  if (state.dedupe && dupes > 0) notes.push({ kind: "ok", text: `Se quitaron ${num(dupes)} filas repetidas.`, action: { label: "Volver a incluirlas", run: () => { state.dedupe = false; showDashboard(location.hash); } } });
  const missing = [["branch", "sucursal"], ["category", "categoría"], ["product", "producto"], ["seller", "vendedor"]].filter(([k]) => !state.mapping[k]).map(([, l]) => l);
  if (missing.length) notes.push({ kind: "info", text: `Tu archivo no trae ${missing.join(", ")}, así que esas vistas no aparecen.`, action: { label: "Revisar columnas", run: () => showMapping() } });

  history.replaceState(null, "", location.pathname + location.search + keepHash);
  state.dashboard = startDashboard({
    root: app, rows: use, goals: state.goals, sourceName: state.fileName, mode: "app", brand: BRAND, vendorBase: VENDOR, notes,
    handlers: {
      onChangeFile: () => { reset(); showIntake(); },
      onAddGoals: () => goalsInput.click(),
      onSave: () => saveCopy({ rows: use, goals: state.goals, sourceName: state.fileName, dashboard: state.dashboard, flash: (t) => state.dashboard.flash(t) }),
    },
  });
}

window.__app = { buildCopy: () => saveCopy({ rows: prepareSales(state.records, state.mapping).rows, goals: state.goals, sourceName: state.fileName, dashboard: state.dashboard, flash: () => {}, deliver: false }), state, loadFile: loadSales, loadGoals: (f) => { const dt = new DataTransfer(); dt.items.add(f); goalsInput.files = dt.files; goalsInput.dispatchEvent(new Event("change")); }, showDashboard };
showIntake();
if (new URLSearchParams(location.search).has("sample")) loadSample();
