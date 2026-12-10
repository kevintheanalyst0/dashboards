// Bundles app/viewer.js (and the kit pieces it uses) into one classic script, app/viewer.bundle.js, which "Guardar tablero"
// copies into the saved file. Re-run after changing anything under app/ or src/ that the dashboard uses.
import { build } from "esbuild";
import { statSync } from "node:fs";
await build({ entryPoints: ["app/viewer.js"], bundle: true, minify: true, format: "iife", target: "es2020", outfile: "app/viewer.bundle.js", legalComments: "none", logLevel: "info" });
console.log(`app/viewer.bundle.js ${(statSync("app/viewer.bundle.js").size / 1024).toFixed(0)} KB`);
