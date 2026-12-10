// The pieces of the dashboard that the kit does not ship: quick periods, progress against the goal, charts with a goal
// line, and ranking tables that filter when you click a row. Every widget is {el, update, resize?, dispose?}.
import { h, clear } from "../kit/src/ui/dom.js";
import { Button, Card, KpiTile } from "../kit/src/ui/components.js";
import { fmt } from "../kit/src/core/format.js";
import { dayToISO } from "../kit/src/core/values.js";
import { goalFor, statusOf, STATUS_LABEL, previousPeriod, change, periodPresets, projection, monthOf, monthSpan } from "../src/goals.js";

import { theme } from "../kit/src/ui/charts.js";
const FONT = '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
// the charts wear the page's accent (see kit/src/ui/charts.js); the goal line is dark so it reads against any accent
let ACCENT = "#4a5ba6", DIM = "#cdd3e8", RGB = "74,91,166";
const GOOD = "#1f9d6a", WARN = "#d4860f", BAD = "#d4443a", TONE_COLOR = { ok: GOOD, warn: WARN, bad: BAD };
const GOAL = "#1f2842", GRID = "rgba(58,74,128,0.14)";
function refreshTheme() { const t = theme(); ACCENT = t.accent; DIM = t.dim; RGB = [1, 3, 5].map((i) => parseInt(t.accent.slice(i, i + 2), 16)).join(","); }
export const STATUS_COLOR = { ok: "var(--kit-good)", warn: "var(--kit-warn)", bad: "var(--kit-bad)" };
const money = (v) => fmt.money(v);
const sumOf = { name: "v", op: "sum", column: "amount" };

// ---------- shared reading of the current view ----------
const dateFilter = (engine) => engine.snapshot().find((f) => f.column === "date" && f.kind === "range");

/** The stretch of days on screen: the date filter, or the whole file. */
export function currentRange(ctx) {
  const f = dateFilter(ctx.engine);
  const from = f && f.min > -Infinity ? Math.max(f.min, ctx.extent.min) : ctx.extent.min;
  const to = f && f.max < Infinity ? Math.min(f.max, ctx.extent.max) : ctx.extent.max;
  return { from, to };
}
/** A goal belongs to a branch and a month; with a category, product or seller filter it says nothing. */
export const goalApplies = (ctx) => ctx.goals.length > 0 && !["category", "product", "seller"].some((c) => ctx.engine.has(c));

/** Sales per day with every filter except the date one (so periods before the one on screen can be compared). */
function salesByDay(ctx) {
  const map = new Map();
  for (const r of ctx.engine.query({ dims: ["date"], measures: [sumOf], exclude: ["date"] })) map.set(r.date, r.v);
  return map;
}
const sumDays = (map, from, to) => { let t = 0; for (const [d, v] of map) if (d >= from && d <= to) t += v; return t; };

function compareChange(ctx) {
  const { from, to } = currentRange(ctx);
  const prev = previousPeriod(from, to);
  if (prev.from < ctx.extent.min) return null;
  const days = salesByDay(ctx);
  return change(sumDays(days, from, to), sumDays(days, prev.from, prev.to));
}
function compareHint(ctx) {
  const c = compareChange(ctx);
  return c === null ? "" : `${c >= 0 ? "▲" : "▼"} ${fmt.percent(Math.abs(c))} vs. el periodo anterior`;
}
/** Colour of a change: up is good, down is bad, and almost nothing is left plain. */
const changeTone = (c) => (c === null || Math.abs(c) < 0.005 ? "" : c > 0 ? "good" : "bad");

const echartsBase = () => {
  refreshTheme();
  return { animationDuration: 420, animationEasing: "cubicOut", animationDurationUpdate: 260, textStyle: { fontFamily: FONT } };
};
const tip = (formatter) => ({
  trigger: "axis", confine: true, backgroundColor: "rgba(27,34,54,0.92)", borderColor: "rgba(27,34,54,0.92)", padding: [9, 13],
  textStyle: { color: "#ffffff", fontFamily: FONT, fontSize: 13 }, extraCssText: "border-radius:12px;box-shadow:0 12px 32px rgba(10,16,28,.28);",
  axisPointer: { type: "shadow", shadowStyle: { color: "rgba(20,30,50,0.045)" } }, formatter,
});
const axisCat = (data) => ({ type: "category", data, axisTick: { show: false }, axisLine: { lineStyle: { color: "rgba(58,74,128,0.22)" } }, axisLabel: { color: "#4d5772", fontSize: 12, fontFamily: FONT, hideOverlap: true } });
const axisVal = { type: "value", axisLabel: { color: "#7b86a3", fontSize: 11, fontFamily: FONT, formatter: (v) => fmt.moneyCompact(v) }, splitLine: { lineStyle: { color: GRID, type: "dashed" } } };

function chartCard({ title, sub, span, ariaLabel }) {
  const host = h("div", { class: "kit-chart", role: "img", "aria-label": ariaLabel || title });
  const el = Card({ title, sub, className: span, children: [host] });
  const chart = window.echarts.init(host, null, { renderer: "canvas" });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => chart.resize()) : null;
  if (ro) ro.observe(host);
  return { el, chart, host, setTitle: (t) => { el.querySelector(".kit-card-title").textContent = t; }, dispose: () => { if (ro) ro.disconnect(); chart.dispose(); } };
}

// ---------- quick periods ----------
export function periodBar(ctx) {
  return { type: "custom", span: 12, build: ({ engine }) => {
    const presets = periodPresets(ctx.extent);
    const label = h("span", { class: "db-range" });
    const buttons = presets.map((p) => Button({ label: p.label, small: true, onClick: () => { if (p.id === "todo") engine.clear("date"); else engine.setRange("date", p.from, p.to); } }));
    buttons.forEach((b, i) => { b.dataset.period = presets[i].id; });
    const el = h("div", { class: "db-periods", role: "group", "aria-label": "Periodo" }, h("div", { class: "db-period-btns" }, buttons), label);
    return {
      el,
      update: () => {
        const { from, to } = currentRange(ctx);
        presets.forEach((p, i) => buttons[i].setAttribute("aria-pressed", String(from === p.from && to === p.to)));
        label.textContent = `${fmt.date(from)} – ${fmt.date(to)}`;
      },
    };
  } };
}

// ---------- KPI: sales with a comparison ----------
export function salesKpi(ctx) {
  return { type: "kpi", span: 3, label: "Ventas", measure: sumOf, format: "money", hint: () => compareHint(ctx), tone: () => changeTone(compareChange(ctx)) };
}

// ---------- KPI: progress against the goal ----------
export function goalKpi(ctx) {
  return { type: "custom", span: 3, build: ({ engine }) => {
    const tile = KpiTile({ label: "Avance vs. meta" });
    const fill = h("div", { class: "db-bar-fill" });
    const bar = h("div", { class: "db-bar", "aria-hidden": "true" }, fill);
    const pill = h("span", { class: "db-pill" });
    const extra = h("div", { class: "db-kpi-extra" });
    tile.el.append(h("div", { class: "db-kpi-row" }, bar, pill), extra);
    const none = (text, action) => {
      tile.update("—", text); bar.style.visibility = "hidden"; pill.style.display = "none"; clear(extra);
      if (action) extra.append(Button({ label: "Agregar metas", small: true, onClick: ctx.onAddGoals }));
    };
    return {
      el: tile.el,
      update: () => {
        if (!ctx.goals.length) { none(ctx.onAddGoals ? "Agrega tu archivo de metas para ver el avance" : "Este archivo no incluye metas", !!ctx.onAddGoals); return; }
        if (!goalApplies(ctx)) { none("La meta es por sucursal: no aplica con un filtro de categoría, producto o vendedor"); return; }
        const { from, to } = currentRange(ctx);
        const { goal, covered } = goalFor(ctx.goals, { branches: engine.selected("branch"), from, to, asOf: ctx.asOf });
        if (!covered || !(goal > 0)) { none("No hay meta para estas fechas"); return; }
        const sales = engine.totals([sumOf]).v;
        const ratio = sales / goal, status = statusOf(ratio);
        const partial = to >= ctx.asOf && ctx.asOf < monthSpan(monthOf(ctx.asOf))[1] && from <= ctx.asOf && monthOf(to) === monthOf(ctx.asOf);
        tile.update(`${Math.round(ratio * 100)} %`, `${money(sales)} de ${money(goal)}${partial ? " a la fecha" : ""}`, { ok: "good", warn: "warn", bad: "bad" }[status], "");
        bar.style.visibility = ""; fill.style.width = `${Math.min(100, ratio * 100)}%`; fill.style.background = STATUS_COLOR[status];
        pill.style.display = ""; pill.textContent = STATUS_LABEL[status]; pill.style.color = STATUS_COLOR[status]; pill.style.background = `color-mix(in srgb, ${STATUS_COLOR[status]} 12%, transparent)`;
        clear(extra);
        const p = projection({ sales, from, to, asOf: ctx.asOf });
        if (p) {
          const [m1, m2] = monthSpan(monthOf(ctx.asOf));
          const full = goalFor(ctx.goals, { branches: engine.selected("branch"), from: m1, to: m2, asOf: m2 }).goal;
          if (full > 0) extra.append(`Al ritmo de hoy cerrarías el mes en ${money(p.projected)} (${Math.round((p.projected / full) * 100)} % de la meta).`);
        }
      },
    };
  } };
}

// ---------- chart: sales by month against the goal ----------
export function monthGoalChart(ctx, { span = 8 } = {}) {
  return { type: "custom", span, build: ({ engine }) => {
    const c = chartCard({ title: "Ventas por mes", sub: ctx.goals.length ? "contra la meta" : "", span: "", ariaLabel: "Ventas por mes contra la meta" });
    let months = [];
    c.chart.on("click", (p) => {
      const key = months[p.dataIndex]; if (!key) return;
      const [a, b] = monthSpan(key), from = Math.max(a, ctx.extent.min), to = Math.min(b, ctx.extent.max);
      const cur = currentRange(ctx);
      if (cur.from === from && cur.to === to) engine.clear("date"); else engine.setRange("date", from, to);
    });
    return {
      el: c.el, resize: () => c.chart.resize(), dispose: c.dispose,
      update: () => {
        const rows = engine.query({ dims: ["month"], measures: [sumOf], exclude: ["date"], sort: { by: "month" } });
        months = rows.map((r) => r.month);
        const useGoals = goalApplies(ctx), sel = engine.selected("branch");
        const range = currentRange(ctx), whole = range.from === ctx.extent.min && range.to === ctx.extent.max;
        const goals = months.map((m) => { if (!useGoals) return null; const [a, b] = monthSpan(m); return goalFor(ctx.goals, { branches: sel, from: a, to: b, asOf: ctx.asOf }).goal; });
        const inRange = (m) => { const [a, b] = monthSpan(m); return a <= range.to && b >= range.from; };
        const partial = (m) => { const [a, b] = monthSpan(m); return a < ctx.extent.min || b > ctx.asOf; };
        const labels = months.map((m) => fmt.month(m) + (partial(m) ? " *" : ""));
        c.chart.setOption({
          ...echartsBase(), grid: { left: 8, right: 14, top: 28, bottom: 6, containLabel: true },
          legend: useGoals ? { top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 6, textStyle: { color: "#4d5772", fontSize: 12, fontFamily: FONT } } : undefined,
          tooltip: tip((ps) => {
            const i = ps[0].dataIndex, s = rows[i].v, g = goals[i];
            let t = `<b>${fmt.month(months[i])}</b>${partial(months[i]) ? ' <span style="color:#8e8e93">(mes incompleto)</span>' : ""}<br>Ventas: ${money(s)}`;
            if (g > 0) t += `<br>Meta${partial(months[i]) ? " a la fecha" : ""}: ${money(g)}<br>Avance: ${Math.round((s / g) * 100)} %`;
            return t;
          }),
          xAxis: axisCat(labels), yAxis: axisVal,
          series: [
            { name: "Ventas", type: "bar", barMaxWidth: 34, cursor: "pointer", itemStyle: { color: ACCENT }, data: rows.map((r, i) => ({ value: r.v, itemStyle: { color: useGoals && goals[i] > 0 ? TONE_COLOR[statusOf(r.v / goals[i])] : ACCENT, opacity: whole || inRange(r.month) ? 1 : 0.32, borderRadius: [9, 9, 3, 3] } })) },
            ...(useGoals ? [{ name: "Meta", type: "line", data: goals, symbol: "circle", symbolSize: 8, lineStyle: { width: 2, color: GOAL, type: "dashed" }, itemStyle: { color: "#fff", borderColor: GOAL, borderWidth: 2 }, z: 5, connectNulls: false }] : []),
          ],
        }, true);
      },
    };
  } };
}

// ---------- chart: sales over the days on screen, against the period before ----------
export function dailyChart(ctx, { span = 8 } = {}) {
  return { type: "custom", span, build: ({ engine }) => {
    const c = chartCard({ title: "Ventas por día", span: "", ariaLabel: "Ventas por día" });
    return {
      el: c.el, resize: () => c.chart.resize(), dispose: c.dispose,
      update: () => {
        const { from, to } = currentRange(ctx);
        const byDay = salesByDay(ctx);
        const daysCount = to - from + 1, weekly = daysCount > 62;
        const keyOf = weekly ? (d) => Math.floor((d + 3) / 7) : (d) => d;
        const step = weekly ? 7 : 1;
        const labels = [], cur = [], prev = [], tips = [];
        const prevRange = previousPeriod(from, to);
        const canCompare = !weekly && prevRange.from >= ctx.extent.min;
        if (weekly) {
          const sums = new Map();
          for (let d = from; d <= to; d++) { const k = keyOf(d); sums.set(k, (sums.get(k) || 0) + (byDay.get(d) || 0)); }
          for (const [k, v] of sums) { const monday = k * 7 - 3; labels.push(fmt.date(Math.max(monday, from)).slice(0, -5)); cur.push(v); tips.push(`Semana del ${fmt.date(Math.max(monday, from))}`); }
        } else {
          for (let d = from; d <= to; d += step) {
            labels.push(fmt.date(d).slice(0, -5)); cur.push(byDay.get(d) || 0); tips.push(fmt.date(d));
            if (canCompare) prev.push(byDay.get(d - daysCount) || 0);
          }
        }
        const tone = canCompare ? changeTone(compareChange(ctx)) : "", lineColor = tone === "good" ? GOOD : tone === "bad" ? BAD : ACCENT;
        const lineRgb = [1, 3, 5].map((i) => parseInt(lineColor.slice(i, i + 2), 16)).join(",");
        c.setTitle(weekly ? "Ventas por semana" : "Ventas por día");
        c.chart.setOption({
          ...echartsBase(), grid: { left: 8, right: 18, top: canCompare ? 28 : 18, bottom: 6, containLabel: true },
          legend: canCompare ? { top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 6, textStyle: { color: "#4d5772", fontSize: 12, fontFamily: FONT } } : undefined,
          tooltip: { ...tip((ps) => `<b>${tips[ps[0].dataIndex]}</b>` + ps.map((p) => `<br>${p.marker} ${p.seriesName}: ${money(Array.isArray(p.value) ? p.value[1] : p.value)}`).join("")), axisPointer: { type: "line", lineStyle: { color: "#a9b3d0", type: "dashed" } } },
          xAxis: { ...axisCat(labels), boundaryGap: false, axisLabel: { color: "#4d5772", fontSize: 12, fontFamily: FONT, hideOverlap: true, interval: "auto" } }, yAxis: axisVal,
          series: [
            ...(canCompare ? [{ name: "Periodo anterior", type: "line", data: prev, showSymbol: false, smooth: 0.3, lineStyle: { width: 2, color: "#9aa5c4", type: "dashed" }, itemStyle: { color: "#9aa5c4" }, z: 1 }] : []),
            { name: "Este periodo", type: "line", data: cur, showSymbol: false, symbolSize: 10, smooth: 0.3, lineStyle: { width: 3, color: lineColor, cap: "round" }, itemStyle: { color: lineColor, borderColor: "#fff", borderWidth: 3 },
              areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `rgba(${lineRgb},0.24)` }, { offset: 1, color: `rgba(${lineRgb},0)` }] } }, z: 2 },
          ],
        }, true);
      },
    };
  } };
}

// ---------- chart: sales by day of the week, Monday first ----------
const WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export function weekdayChart(ctx, { span = 6 } = {}) {
  return { type: "custom", span, build: ({ engine }) => {
    const c = chartCard({ title: "Por día de la semana", span: "" });
    c.chart.on("click", (p) => engine.select("weekday", WEEKDAYS[p.dataIndex]));
    return {
      el: c.el, resize: () => c.chart.resize(), dispose: c.dispose,
      update: () => {
        const by = new Map(engine.query({ dims: ["weekday"], measures: [sumOf], exclude: ["weekday"] }).map((r) => [r.weekday, r.v]));
        const sel = new Set(engine.selected("weekday"));
        c.chart.setOption({
          ...echartsBase(), grid: { left: 8, right: 14, top: 18, bottom: 6, containLabel: true },
          tooltip: tip((ps) => `<b>${ps[0].name}</b><br>Ventas: ${money(ps[0].value)}`),
          xAxis: axisCat(WEEKDAYS), yAxis: axisVal,
          series: [{ type: "bar", barMaxWidth: 40, cursor: "pointer", data: WEEKDAYS.map((d) => ({ value: by.get(d) || 0, itemStyle: { color: !sel.size || sel.has(d) ? ACCENT : DIM, borderRadius: [6, 6, 0, 0] } })) }],
        }, true);
      },
    };
  } };
}

// ---------- table: branches against their goal ----------
export function branchGoalTable(ctx) {
  return { type: "custom", span: 12, build: ({ engine }) => {
    const body = h("tbody");
    const table = h("table", { class: "db-table goals" }, h("thead", {}, h("tr", {}, h("th", {}, "Sucursal"), h("th", { class: "num" }, "Ventas"), h("th", { class: "num" }, "Meta"), h("th", { class: "db-progress-col" }, "Avance"))), body);
    const note = h("p", { class: "kit-hint", style: "margin:10px 2px 0" });
    const el = Card({ title: "Cómo va cada sucursal", sub: ctx.goals.length ? "contra su meta" : "", children: [h("div", { class: "kit-table-wrap" }, table), note] });
    return {
      el,
      update: () => {
        const rows = engine.query({ dims: ["branch"], measures: [sumOf], exclude: ["branch"], sort: { by: "v", desc: true } });
        const sel = new Set(engine.selected("branch"));
        const { from, to } = currentRange(ctx), useGoals = goalApplies(ctx);
        clear(body);
        for (const r of rows) {
          const g = useGoals ? goalFor(ctx.goals, { branches: [r.branch], from, to, asOf: ctx.asOf }) : { goal: null };
          const ratio = g.goal > 0 ? r.v / g.goal : null, status = statusOf(ratio);
          const progress = ratio === null ? h("span", { class: "kit-hint" }, "—") : h("div", { class: "db-progress" },
            h("div", { class: "db-bar" }, h("div", { class: "db-bar-fill", style: `width:${Math.min(100, ratio * 100)}%;background:${STATUS_COLOR[status]}` })),
            h("span", { class: "db-pct", style: `color:${STATUS_COLOR[status]}` }, `${Math.round(ratio * 100)} %`),
            h("span", { class: "db-pill", style: `color:${STATUS_COLOR[status]};background:color-mix(in srgb, ${STATUS_COLOR[status]} 12%, transparent)` }, STATUS_LABEL[status]));
          const tr = h("tr", { class: `db-pick${sel.has(r.branch) ? " on" : ""}`, tabindex: "0", role: "button", "aria-pressed": String(sel.has(r.branch)), dataset: { branch: r.branch }, onclick: () => engine.select("branch", r.branch), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); engine.select("branch", r.branch); } } },
            h("td", { class: "name" }, r.branch), h("td", { class: "num" }, money(r.v)), h("td", { class: "num" }, g.goal > 0 ? money(g.goal) : "—"), h("td", {}, progress));
          body.append(tr);
        }
        note.textContent = !ctx.goals.length ? "Agrega tu archivo de metas para ver el avance de cada sucursal." : !useGoals ? "La meta es por sucursal: no aplica con un filtro de categoría, producto o vendedor." : "Toca una sucursal para ver solo sus números en todo el tablero.";
      },
    };
  } };
}

// ---------- table: a ranking (sellers) with a click to filter ----------
export function rankTable(ctx, { title, dim, label, hasOrder }) {
  return { type: "custom", span: 12, build: ({ engine }) => {
    const body = h("tbody");
    const head = h("tr", {}, h("th", {}, label), h("th", { class: "num" }, "Ventas"), hasOrder && h("th", { class: "num" }, "Pedidos"), hasOrder && h("th", { class: "num" }, "Ticket promedio"), h("th", { class: "num" }, "% del total"));
    const el = Card({ title, children: [h("div", { class: "kit-table-wrap" }, h("table", { class: hasOrder ? "db-table rank-order" : "db-table" }, h("thead", {}, head), body)), h("p", { class: "kit-hint", style: "margin:10px 2px 0" }, "Toca una fila para filtrar todo el tablero.")] });
    return {
      el,
      update: () => {
        const measures = [sumOf, ...(hasOrder ? [{ name: "o", op: "distinct", column: "order" }] : [])];
        const rows = engine.query({ dims: [dim], measures, exclude: [dim], sort: { by: "v", desc: true } });
        const total = rows.reduce((t, r) => t + r.v, 0), sel = new Set(engine.selected(dim));
        clear(body);
        for (const r of rows) {
          body.append(h("tr", { class: `db-pick${sel.has(r[dim]) ? " on" : ""}`, tabindex: "0", role: "button", "aria-pressed": String(sel.has(r[dim])), onclick: () => engine.select(dim, r[dim]), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); engine.select(dim, r[dim]); } } },
            h("td", { class: "name" }, r[dim]), h("td", { class: "num" }, money(r.v)), hasOrder && h("td", { class: "num" }, fmt.int(r.o)), hasOrder && h("td", { class: "num" }, r.o ? money(r.v / r.o) : "—"), h("td", { class: "num" }, total ? fmt.percent(r.v / total) : "—")));
        }
      },
    };
  } };
}

export { dayToISO };
