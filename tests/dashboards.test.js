import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBuffer, toRecords, isoToDay, Dataset, Engine } from "../kit/src/core/index.js";
import { autoMapSales, autoMapGoals, mappingIsValid, looksLikeGoals, SALES_FIELDS, GOAL_FIELDS, prepareSales, prepareGoals, parseMonth, countDuplicates, removeDuplicates, goalFor, statusOf, previousPeriod, change, periodPresets, projection, monthOf, monthSpan, addMonths } from "../src/index.js";

const day = (iso) => isoToDay(iso);
const load = (file) => parseBuffer(readFileSync(new URL(`../data/${file}`, import.meta.url)), file).tables[0];
const salesTable = load("ventas-ejemplo.csv"), goalsTable = load("metas-ejemplo.csv");
const sales = prepareSales(toRecords(salesTable), autoMapSales(salesTable.headers).mapping).rows;
const goals = prepareGoals(toRecords(goalsTable), autoMapGoals(goalsTable.headers).mapping).goals;
const AS_OF = day("2026-11-15");
const r2 = (n) => Math.round(n * 100) / 100;

// The expected numbers below were computed independently in Python straight from the two CSV files.
const SCHEMA = [{ name: "date", type: "date" }, { name: "amount", type: "number" }, { name: "branch", type: "text" }, { name: "category", type: "text" }, { name: "product", type: "text" }, { name: "seller", type: "text" }, { name: "quantity", type: "number" }, { name: "order", type: "text" }];
const engine = () => { const ds = Dataset.fromRecords(sales, SCHEMA); ds.derive("month", "date", "month"); return new Engine(ds); };
const sum = { name: "v", op: "sum", column: "amount" };
const salesBetween = (e, a, b) => r2(e.query({ dims: ["date"], measures: [sum], exclude: ["date"] }).filter((r) => r.date >= day(a) && r.date <= day(b)).reduce((t, r) => t + r.v, 0));

test("the sample files are recognised by their headers and load completely", () => {
  assert.equal(autoMapSales(salesTable.headers).missingRequired.length, 0);
  assert.ok(mappingIsValid(SALES_FIELDS, autoMapSales(salesTable.headers).mapping));
  assert.ok(mappingIsValid(GOAL_FIELDS, autoMapGoals(goalsTable.headers).mapping));
  assert.equal(sales.length, 8657);
  assert.equal(goals.length, 52);
  assert.ok(looksLikeGoals(goalsTable.headers));
  assert.ok(!looksLikeGoals(salesTable.headers));
});

test("totals of the whole sales file match the independent computation", () => {
  const e = engine();
  const t = e.totals([sum, { name: "o", op: "distinct", column: "order" }, { name: "u", op: "sum", column: "quantity" }, { name: "b", op: "distinct", column: "branch" }, { name: "s", op: "distinct", column: "seller" }, { name: "p", op: "distinct", column: "product" }]);
  assert.equal(r2(t.v), 13336119.53);
  assert.equal(t.o, 4094);
  assert.equal(t.u, 239037);
  assert.deepEqual([t.b, t.s, t.p], [4, 12, 60]);
});

test("sales of a stretch of days, with and without a branch filter", () => {
  const e = engine();
  assert.equal(salesBetween(e, "2026-11-01", "2026-11-15"), 561543.13);
  assert.equal(salesBetween(e, "2026-10-01", "2026-10-31"), 1173483.44);
  assert.equal(salesBetween(e, "2026-10-17", "2026-10-31"), 545109.66);
  e.select("branch", "Zamora");
  assert.equal(salesBetween(e, "2026-11-01", "2026-11-15"), 105062.06);
});

test("goal to date: a whole month counts in full, the month in progress only for the days that have passed", () => {
  assert.equal(goalFor(goals, { from: day("2026-10-01"), to: day("2026-10-31"), asOf: AS_OF }).goal, 1204000);
  assert.equal(goalFor(goals, { from: day("2026-11-01"), to: day("2026-11-30"), asOf: AS_OF }).goal, 603000);   // 15 of 30 days, goal 1,206,000
  assert.equal(goalFor(goals, { branches: ["Zamora"], from: day("2026-11-01"), to: day("2026-11-15"), asOf: AS_OF }).goal, 112000);
  assert.equal(goalFor(goals, { from: day("2025-11-16"), to: AS_OF, asOf: AS_OF }).goal, 13532000);
});

test("goal is unknown, not zero, when the file has no goal for those months", () => {
  const r = goalFor(goals, { from: day("2027-03-01"), to: day("2027-03-31"), asOf: day("2027-03-31") });
  assert.equal(r.covered, false);
  assert.equal(r.goal, null);
  assert.equal(goalFor([], { from: 1, to: 100, asOf: 100 }).goal, null);
});

test("goal for part of a month is prorated by days", () => {
  const oct = goalFor(goals, { from: day("2026-10-01"), to: day("2026-10-10"), asOf: AS_OF }).goal;
  assert.ok(Math.abs(oct - (1204000 * 10) / 31) < 1e-6);
});

test("traffic light and comparison helpers", () => {
  assert.equal(statusOf(1), "ok"); assert.equal(statusOf(1.4), "ok");
  assert.equal(statusOf(0.99), "warn"); assert.equal(statusOf(0.9), "warn");
  assert.equal(statusOf(0.89), "bad"); assert.equal(statusOf(null), null);
  assert.deepEqual(previousPeriod(day("2026-11-01"), day("2026-11-15")), { from: day("2026-10-17"), to: day("2026-10-31") });
  assert.ok(Math.abs(change(561543.13, 545109.66) - 0.030147) < 1e-5);
  assert.equal(change(5, 0), null);
  assert.equal(change(5, null), null);
});

test("quick periods are relative to the last day with data", () => {
  const p = periodPresets({ min: day("2025-11-16"), max: AS_OF });
  const by = Object.fromEntries(p.map((x) => [x.id, x]));
  assert.deepEqual([by.mes.from, by.mes.to], [day("2026-11-01"), AS_OF]);
  assert.deepEqual([by["mes-pasado"].from, by["mes-pasado"].to], [day("2026-10-01"), day("2026-10-31")]);
  assert.deepEqual([by["3-meses"].from, by["3-meses"].to], [day("2026-09-01"), AS_OF]);
  assert.deepEqual([by.todo.from, by.todo.to], [day("2025-11-16"), AS_OF]);
  assert.equal(salesBetween(engine(), "2026-09-01", "2026-11-15"), 2846656.16);
});

test("projection only makes sense for the month in progress, from its first day to the last day with data", () => {
  const p = projection({ sales: 561543.13, from: day("2026-11-01"), to: AS_OF, asOf: AS_OF });
  assert.ok(Math.abs(p.projected - 561543.13 * 2) < 1e-6);
  assert.deepEqual([p.elapsed, p.days], [15, 30]);
  assert.equal(projection({ sales: 1, from: day("2026-10-01"), to: day("2026-10-31"), asOf: AS_OF }), null);
  assert.equal(projection({ sales: 1, from: day("2026-11-05"), to: AS_OF, asOf: AS_OF }), null);
  assert.equal(projection({ sales: 1, from: day("2026-10-01"), to: day("2026-10-31"), asOf: day("2026-10-31") }), null);   // month is over
});

test("months: spans, arithmetic and the many ways a month is written", () => {
  assert.deepEqual(monthSpan("2026-02"), [day("2026-02-01"), day("2026-02-28")]);
  assert.equal(addMonths("2026-01", -1), "2025-12"); assert.equal(addMonths("2026-11", 3), "2027-02");
  assert.equal(monthOf(day("2026-11-15")), "2026-11");
  for (const [text, want] of [["2026-11", "2026-11"], ["2026-3", "2026-03"], ["nov 2026", "2026-11"], ["Noviembre de 2026", "2026-11"], ["ene-2027", "2027-01"], ["11/2026", "2026-11"], ["15/03/2026", "2026-03"], ["2026-13", null], ["algo", null], ["", null]]) assert.equal(parseMonth(text), want, String(text));
});

test("a goals file with repeated branch and month adds them up; bad rows are counted and dropped", () => {
  const recs = [{ b: "A", m: "2026-01", g: "1,000" }, { b: "A", m: "ene 2026", g: "500" }, { b: "", m: "2026-02", g: "10" }, { b: "B", m: "xx", g: "10" }, { b: "B", m: "2026-02", g: "abc" }, { b: "B", m: "2026-02", g: "-5" }];
  const r = prepareGoals(recs, { branch: "b", month: "m", goal: "g" });
  assert.deepEqual(r.goals, [{ branch: "A", month: "2026-01", goal: 1500 }]);
  assert.equal(r.dropped, 4);
});

test("sales rows without a valid date or amount are dropped and counted; optional columns may be missing", () => {
  const recs = [{ f: "16/11/2026", t: "$1,200.50" }, { f: "no es fecha", t: "10" }, { f: "17/11/2026", t: "" }, { f: "17/11/2026", t: "300" }];
  const r = prepareSales(recs, { date: "f", amount: "t" });
  assert.equal(r.rows.length, 2); assert.equal(r.dropped, 2);
  assert.equal(r.rows[0].amount, 1200.5); assert.equal(r.rows[0].date, "2026-11-16");
  assert.equal(r.rows[0].branch, undefined);
});

test("exact repeated rows are counted and can be removed", () => {
  const row = { date: "2026-11-01", amount: 10, order: "A1", product: "x", branch: "B" };
  const rows = [row, { ...row }, { ...row, amount: 11 }];
  assert.equal(countDuplicates(rows), 1);
  assert.equal(removeDuplicates(rows).length, 2);
});

test("headers in English and other Spanish names are recognised too", () => {
  const a = autoMapSales(["Date", "Branch", "Product", "Salesperson", "Category", "Quantity", "Total", "Order_ID"]);
  assert.equal(a.missingRequired.length, 0);
  assert.deepEqual(a.mapping, { date: "Date", branch: "Branch", product: "Product", seller: "Salesperson", category: "Category", quantity: "Quantity", amount: "Total", order: "Order_ID" });
  const b = autoMapSales(["Fecha de venta", "Tienda", "Artículo", "Vendedora", "Monto"]);
  assert.equal(b.mapping.date, "Fecha de venta"); assert.equal(b.mapping.branch, "Tienda"); assert.equal(b.mapping.amount, "Monto"); assert.equal(b.mapping.seller, "Vendedora");
  assert.ok(autoMapSales(["Producto", "Cantidad"]).missingRequired.length > 0);
});

test("a real file of about 100,000 rows stays quick: build, filter and aggregate", () => {
  const rows = [];
  for (let i = 0; i < 100000; i++) rows.push({ date: `2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, amount: (i % 997) + 0.5, branch: `S${i % 7}`, category: `C${i % 9}`, product: `P${i % 80}`, seller: `V${i % 15}`, quantity: 1 + (i % 5), order: `O${i}` });
  const t0 = performance.now();
  const e = new Engine(Dataset.fromRecords(rows, SCHEMA));
  const built = performance.now() - t0;
  const t1 = performance.now();
  e.select("branch", "S3");
  e.query({ dims: ["category"], measures: [sum], exclude: ["category"] });
  e.query({ dims: ["product"], measures: [sum], exclude: ["product"], limit: 10 });
  const worked = performance.now() - t1;
  assert.ok(built < 3000, `built in ${built.toFixed(0)} ms`);
  assert.ok(worked < 500, `filtered and aggregated in ${worked.toFixed(0)} ms`);
});
