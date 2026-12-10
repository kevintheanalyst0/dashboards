// Goals, periods and comparisons. Pure functions on day numbers (days since 1970-01-01, as in the kit).
import { dayFromYMD, dayToYMD } from "../kit/src/core/index.js";

const pad = (n) => String(n).padStart(2, "0");

export const monthOf = (day) => { const { y, m } = dayToYMD(day); return `${y}-${pad(m)}`; };
/** [first day, last day] of a "YYYY-MM" month. */
export function monthSpan(key) {
  const [y, m] = key.split("-").map(Number);
  const first = dayFromYMD(y, m, 1);
  const next = m === 12 ? dayFromYMD(y + 1, 1, 1) : dayFromYMD(y, m + 1, 1);
  return [first, next - 1];
}
export const addMonths = (key, n) => { const [y, m] = key.split("-").map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };

/**
 * The goal that applies to a stretch of days. Each monthly goal counts in proportion to the days of that month that fall
 * inside [from, to] and are not later than `asOf` (the last day with data), so "goal to date" is what an even pace would
 * have reached. goals: [{branch, month, goal}]. branches: array of names, or null for all.
 * Returns {goal, covered}: covered is false when no goal exists for any month of the stretch.
 */
export function goalFor(goals, { branches = null, from, to, asOf }) {
  const only = branches && branches.length ? new Set(branches) : null;
  let total = 0, covered = false;
  for (const g of goals) {
    if (only && !only.has(g.branch)) continue;
    const [m1, m2] = monthSpan(g.month);
    const lo = Math.max(m1, from), hi = Math.min(m2, to, asOf);
    if (hi < lo) continue;
    covered = true;
    total += (g.goal * (hi - lo + 1)) / (m2 - m1 + 1);
  }
  return { goal: covered ? total : null, covered };
}

/** Traffic light for sales / goal: at or above goal, within 10 % under, or further under. */
export function statusOf(ratio) {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return null;
  return ratio >= 1 ? "ok" : ratio >= 0.9 ? "warn" : "bad";
}
export const STATUS_LABEL = { ok: "Cumpliendo", warn: "Cerca", bad: "Por debajo" };

/** The equally long stretch right before [from, to]. */
export function previousPeriod(from, to) { const len = to - from + 1; return { from: from - len, to: from - 1 }; }

/** Relative change, or null when there is nothing to compare against. */
export const change = (now, before) => (before === null || before === undefined || !(before > 0) ? null : now / before - 1);

/**
 * Quick periods for the buttons above the dashboard, relative to the last day with data.
 * "This month" is the month of the last day, up to that day.
 */
export function periodPresets({ min, max }) {
  const key = monthOf(max);
  const [m1] = monthSpan(key);
  const prev = monthSpan(addMonths(key, -1));
  const three = monthSpan(addMonths(key, -2))[0];
  const clip = (from, to) => ({ from: Math.max(from, min), to: Math.min(to, max) });
  return [
    { id: "mes", label: "Este mes", ...clip(m1, max) },
    { id: "mes-pasado", label: "Mes pasado", ...clip(prev[0], prev[1]) },
    { id: "3-meses", label: "Últimos 3 meses", ...clip(three, max) },
    { id: "todo", label: "Todo", from: min, to: max },
  ];
}

/**
 * Where the month in progress is heading at the current pace. Only meaningful for a stretch that starts on the first day
 * of the month of `asOf` and runs to `asOf` while the month is not over. Returns {projected, elapsed, days} or null.
 */
export function projection({ sales, from, to, asOf }) {
  const [m1, m2] = monthSpan(monthOf(asOf));
  if (from !== m1 || to !== asOf || asOf >= m2) return null;
  const elapsed = asOf - m1 + 1, days = m2 - m1 + 1;
  return { projected: (sales / elapsed) * days, elapsed, days };
}
