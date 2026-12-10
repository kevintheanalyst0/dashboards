// Builds the two sample files a business would really hand over, from the single source of sample data in ../common:
//   data/ventas-ejemplo.csv  (one row per sold line, Spanish headers, dd/mm/yyyy dates)
//   data/metas-ejemplo.csv   (monthly goal per branch)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv, dayToISO, isoToDay } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/", import.meta.url));
const OUT = fileURLToPath(new URL("../data/", import.meta.url));
const load = (f) => toRecords(parseBuffer(readFileSync(SRC + f), f).tables[0]);
const by = (rows, key) => new Map(rows.map((r) => [r[key], r]));
const P = by(load("products.csv"), "product_id"), B = by(load("branches.csv"), "branch_id"), S = by(load("salespeople.csv"), "salesperson_id");
const ddmmyyyy = (iso) => { const d = dayToISO(isoToDay(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };

const sales = load("sales.csv").map((r) => ({
  Folio: r.order_id, Fecha: ddmmyyyy(r.date), Sucursal: B.get(r.branch_id).branch_name, Vendedor: S.get(r.salesperson_id).salesperson_name,
  Categoría: P.get(r.product_id).category, Producto: P.get(r.product_id).product_name, Cantidad: Number(r.quantity), Importe: Number(r.total),
}));
// The generator sized the goals of the two edge months from the days the sample actually covers (a half month of sales),
// but a goal is always for the whole month: scale those up so the file reads like a business's real monthly goals.
const rawSales = load("sales.csv");
const firstDay = Math.min(...rawSales.map((r) => isoToDay(r.date))), lastDay = Math.max(...rawSales.map((r) => isoToDay(r.date)));
const monthDays = (key) => { const [y, m] = key.split("-").map(Number); return (Date.UTC(y, m, 1) - Date.UTC(y, m - 1, 1)) / 86400000; };
const covered = (key) => { const [y, m] = key.split("-").map(Number); const a = Math.max(firstDay, Date.UTC(y, m - 1, 1) / 86400000), b = Math.min(lastDay, Date.UTC(y, m, 1) / 86400000 - 1); return b - a + 1; };
const wholeMonth = (key, value) => Math.round((value * monthDays(key)) / covered(key) / 1000) * 1000;
const goals = load("targets.csv").map((t) => ({ Sucursal: B.get(t.branch_id).branch_name, Mes: t.month, Meta: wholeMonth(t.month, Number(t.target)) }));
const cols = (rows) => Object.keys(rows[0]).map((k) => ({ key: k, label: k }));
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "ventas-ejemplo.csv", toCsv(cols(sales), sales));
writeFileSync(OUT + "metas-ejemplo.csv", toCsv(cols(goals), goals));
console.log(`ventas-ejemplo.csv: ${sales.length} lines; metas-ejemplo.csv: ${goals.length} goals`);
