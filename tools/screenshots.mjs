// Screenshots of every screen at phone and desktop width (design review and demo assets).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { startServer } from "../kit/tools/serve.mjs";
import { shot, freshProfile } from "../kit/tools/browse.mjs";
import { encodeState, isoToDay } from "../kit/src/core/index.js";

const out = new URL("../demo/screenshots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const profile = freshProfile();
const server = await startServer(4195);
const base = "http://127.0.0.1:4195/index.html";
const frame = (url, w, h) => `http://127.0.0.1:4195/kit/tools/device.html?w=${w}&h=${h}&src=${encodeURIComponent(url)}`;
// a view is a page plus filters, carried in the address: this month, as the dashboard opens
const month = [{ column: "date", kind: "range", min: isoToDay("2026-11-01"), max: isoToDay("2026-11-15") }];
const view = (page, filters = month) => `${base}?sample#${encodeState({ page, filters })}`;
const views = [
  { name: "01-inicio", url: base },
  { name: "02-resumen", url: view("resumen") },
  { name: "03-sucursales", url: view("sucursales") },
  { name: "04-vendedores", url: view("vendedores") },
  { name: "05-productos", url: view("productos", []) },
  { name: "06-columnas", url: `${base}?sample&mapping` },
];
const sizes = [{ tag: "desktop", width: 1280, height: 1000, scale: 1 }, { tag: "mobile", width: 390, height: 844, scale: 2 }];
for (const v of views) for (const s of sizes) {
  const mobile = s.tag === "mobile";
  await shot({ url: mobile ? frame(v.url, s.width, s.height) : v.url, outFile: join(out, `${v.name}-${s.tag}.png`), width: mobile ? 500 : s.width, height: s.height, scale: s.scale, profile });
  console.log("shot", `${v.name}-${s.tag}.png`);
}
(await server)?.close?.();
