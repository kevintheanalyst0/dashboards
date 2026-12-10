// "Guardar tablero": one self-contained HTML file with the data inside, to send by email or chat. It opens by double
// click, works offline and sends nothing anywhere. It carries the view (page and filters) it was saved from.
import { download, inlineFonts } from "../kit/src/ui/dom.js";
import { encodeState } from "../kit/src/core/hashstate.js";

const KEYS = ["date", "amount", "branch", "category", "product", "seller", "quantity", "order"];
const MAX_ROWS = 150000;

export function buildCopyHtml({ rows, goals, sourceName, state, assets, savedAt = new Date() }) {
  const keys = KEYS.filter((k) => rows.some((r) => r[k] !== undefined && r[k] !== null));
  const cols = Object.fromEntries(keys.map((k) => [k, rows.map((r) => (r[k] === undefined ? null : r[k]))]));
  const data = JSON.stringify({ source: sourceName, savedAt: savedAt.toISOString(), goals, cols, state }).replace(/</g, "\\u003c");
  const safe = (js) => js.replace(/<\/(script)/gi, "<\\/$1");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>Cómo voy · ${sourceName.replace(/[<>&"]/g, "")}</title>
<style>${assets.css}</style></head>
<body class="kit"><div id="app"></div>
<script type="application/json" id="data">${data}</script>
<script>${safe(assets.echarts)}</script>
<script>${safe(assets.viewer)}</script>
</body></html>`;
}

export async function saveCopy({ rows, goals, sourceName, dashboard, flash, deliver = true }) {
  if (rows.length > MAX_ROWS) { flash(`Son demasiadas filas para un solo archivo (${rows.length.toLocaleString("es-MX")}). Usa la descarga de Excel de la tabla.`); return; }
  try {
    const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.text(); };
    const [tokens, kit, app, echarts, viewer] = await Promise.all(["kit/src/styles/tokens.css", "kit/src/styles/kit.css", "app/dashboards.css", "kit/vendor/echarts/echarts.min.js", "app/viewer.bundle.js"].map(get));
    const state = { page: dashboard.pageId, filters: dashboard.engine.snapshot() };
    const html = buildCopyHtml({ rows, goals, sourceName, state, assets: { css: `${await inlineFonts(tokens)}\n${kit}\n${app}`, echarts, viewer } });
    const stamp = new Date().toISOString().slice(0, 10);
    if (deliver) { download(`tablero-como-voy-${stamp}.html`, html, "text/html;charset=utf-8"); flash("Tablero guardado"); }
    return html;
  } catch {
    flash("No se pudo guardar el tablero");
  }
}

export { encodeState };
