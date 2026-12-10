// Entry of the saved single-file copy (bundled into app/viewer.bundle.js by tools/build-viewer.mjs).
import { startDashboard } from "./build.js";
import { encodeState } from "../kit/src/core/hashstate.js";

const data = JSON.parse(document.getElementById("data").textContent);
const n = data.cols.date.length, keys = Object.keys(data.cols);
const rows = new Array(n);
for (let i = 0; i < n; i++) { const r = {}; for (const k of keys) if (data.cols[k][i] !== null) r[k] = data.cols[k][i]; rows[i] = r; }
if (data.state && data.state.filters) { try { history.replaceState(null, "", "#" + encodeState(data.state)); } catch { /* some viewers refuse: the copy then opens on this month */ } }
startDashboard({ root: document.getElementById("app"), rows, goals: data.goals || [], sourceName: data.source, mode: "viewer", brand: "Cuadra" });
