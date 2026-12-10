// Screens before the dashboard: the first screen and the column matching screen.
import { h, clear, Button, Banner, Dropzone } from "../kit/src/ui/index.js";

const header = (brand) => h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Cómo voy")));

export function renderIntake(root, { brand, message, onFile, onSample }) {
  clear(root);
  root.append(
    header(brand),
    h("main", { class: "kit-main db-narrow" },
      h("div", { class: "db-hero" }, h("h1", {}, "Cómo vas, de un vistazo"), h("p", {}, "Suelta tu archivo de ventas y ve tus números con filtros, gráficas que se tocan y, si tienes metas, cuánto llevas de cada una. Funciona igual en el celular.")),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      Dropzone({ title: "Arrastra tu archivo de ventas", hint: "Excel (.xlsx) o CSV con una fila por venta: fecha e importe, y si los tienes sucursal, producto, vendedor y folio", onFile, onSample })));
}

export function renderMapping(root, { brand, headers, mapping, fields, previewRows, onConfirm, onCancel, message }) {
  clear(root);
  const selects = new Map();
  const required = new Set(fields.filter((f) => f.required).map((f) => f.key));
  const confirm = Button({ label: "Continuar", kind: "primary", onClick: () => onConfirm(Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]).filter(([, v]) => v))) });
  const hint = h("p", { class: "kit-hint", role: "status" });
  const validate = () => {
    const used = [...selects.values()].map((el) => el.value).filter(Boolean);
    const okRequired = [...required].every((k) => selects.get(k).value);
    const unique = new Set(used).size === used.length;
    confirm.disabled = !(okRequired && unique);
    hint.textContent = !okRequired ? "Elige al menos la fecha y el importe." : !unique ? "Cada columna solo puede usarse una vez." : "";
  };
  const rows = fields.map((f) => {
    const select = h("select", { class: "db-select", id: `map-${f.key}`, onchange: validate },
      h("option", { value: "" }, required.has(f.key) ? "— elige una columna —" : "— no tengo esta columna —"),
      headers.map((hd) => h("option", { value: hd, selected: mapping[f.key] === hd }, hd)));
    selects.set(f.key, select);
    return h("div", { class: "db-map-row" }, h("label", { for: `map-${f.key}` }, f.label, required.has(f.key) ? h("span", { class: "req" }, "*") : null), select);
  });
  const preview = h("div", { class: "db-preview kit-card" }, h("div", { class: "kit-card-title", style: "margin-bottom:8px" }, "Así se ve tu archivo"),
    h("div", { class: "db-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))), h("tbody", {}, previewRows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v === null || v === undefined ? "" : String(v)))))))));
  root.append(
    header(brand),
    h("main", { class: "kit-main db-narrow" },
      h("div", { class: "db-hero" }, h("h1", {}, "Revisemos tus columnas"), h("p", {}, "No reconocimos todas las columnas por su nombre. Dinos cuál es cuál. Indispensables: la fecha y el importe. Las demás son opcionales: el tablero muestra solo lo que tu archivo trae.")),
      message ? Banner({ kind: message.kind, text: message.text }) : null,
      h("div", { class: "db-map" }, rows), hint,
      h("div", { style: "display:flex;gap:10px;flex-wrap:wrap" }, confirm, Button({ label: "Elegir otro archivo", onClick: onCancel })), preview));
  validate();
}
