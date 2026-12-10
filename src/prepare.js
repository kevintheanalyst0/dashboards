// From raw records (keyed by the client's headers) to clean sales rows and goal rows, plus data-quality counts.
import { parseDate, parseNumber, dayToISO } from "../kit/src/core/index.js";

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2026-11", "nov 2026", "noviembre de 2026", "11/2026", or any date -> "2026-11". Returns null if it is none of those. */
export function parseMonth(value) {
  if (value === null || value === undefined || value === "") return null;
  const s = text(value).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  let m = /^(\d{4})-(\d{1,2})$/.exec(s) || /^(\d{4})\/(\d{1,2})$/.exec(s);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${String(+m[2]).padStart(2, "0")}` : null;
  m = /^(\d{1,2})[\/-](\d{4})$/.exec(s);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${String(+m[1]).padStart(2, "0")}` : null;
  m = /^([a-z]+)\.?(?: de | |-|\/)(\d{4})$/.exec(s);
  if (m) { const i = MONTHS.indexOf(m[1].slice(0, 3)); if (i >= 0 && /^[a-z]{3,}$/.test(m[1])) return `${m[2]}-${String(i + 1).padStart(2, "0")}`; }
  const day = parseDate(value);
  return day === null ? null : dayToISO(day).slice(0, 7);
}

/**
 * records: objects keyed by the client's headers. mapping: {fieldKey: header}.
 * Each row: date (ISO), amount, and the optional branch, category, product, seller, quantity, order.
 * Rows without a valid date or amount are dropped and counted.
 */
export function prepareSales(records, mapping) {
  const rows = [];
  let dropped = 0;
  for (const rec of records) {
    const day = parseDate(rec[mapping.date]);
    const amount = parseNumber(rec[mapping.amount]);
    if (day === null || amount === null) { dropped++; continue; }
    const row = { date: dayToISO(day), amount };
    for (const k of ["branch", "category", "product", "seller", "order"]) if (mapping[k]) row[k] = text(rec[mapping[k]]) || null;
    if (mapping.quantity) { const q = parseNumber(rec[mapping.quantity]); row.quantity = q === null ? 0 : q; }
    rows.push(row);
  }
  return { rows, dropped };
}

/** Goal rows: {branch, month:"YYYY-MM", goal}. A branch/month repeated in the file is added up. */
export function prepareGoals(records, mapping) {
  const byKey = new Map();
  let dropped = 0;
  for (const rec of records) {
    const branch = text(rec[mapping.branch]);
    const month = parseMonth(rec[mapping.month]);
    const goal = parseNumber(rec[mapping.goal]);
    if (!branch || !month || goal === null || goal < 0) { dropped++; continue; }
    const key = `${branch}\u0001${month}`;
    const cur = byKey.get(key);
    if (cur) cur.goal += goal; else byKey.set(key, { branch, month, goal });
  }
  return { goals: [...byKey.values()], dropped };
}

const dupKey = (r) => [r.order, r.date, r.branch, r.seller, r.product, r.category, r.quantity, r.amount].join("|");

/** Number of rows that exactly repeat an earlier row (only meaningful when the file has a folio or a product). */
export function countDuplicates(rows) {
  const seen = new Set();
  let dupes = 0;
  for (const r of rows) { const k = dupKey(r); if (seen.has(k)) dupes++; else seen.add(k); }
  return dupes;
}

export function removeDuplicates(rows) {
  const seen = new Set();
  return rows.filter((r) => { const k = dupKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
