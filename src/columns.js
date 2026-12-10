// Which columns the app understands in a sales export and in a goals file, and how to recognise them by header name.
import { matchColumns } from "../kit/src/core/index.js";

export const SALES_FIELDS = [
  { key: "date", label: "Fecha", required: true, aliases: ["fecha de venta", "fecha venta", "fecha factura", "fecha de factura", "fecha documento", "date", "dia"] },
  { key: "amount", label: "Importe", required: true, aliases: ["total", "venta", "ventas", "monto", "importe total", "total venta", "subtotal", "amount", "importe venta"] },
  { key: "branch", label: "Sucursal", aliases: ["tienda", "sucursal nombre", "branch", "branch_name", "plaza", "punto de venta", "local"] },
  { key: "category", label: "Categoría", aliases: ["categoria", "linea", "línea", "familia", "departamento", "rubro", "category", "tipo de producto"] },
  { key: "product", label: "Producto", aliases: ["articulo", "artículo", "descripcion", "descripción", "producto nombre", "product", "product_name", "item", "concepto"] },
  { key: "seller", label: "Vendedor", aliases: ["agente", "vendedora", "ejecutivo", "asesor", "cajero", "salesperson", "salesperson_name", "vendedor nombre"] },
  { key: "quantity", label: "Cantidad", aliases: ["unidades", "piezas", "cant", "cantidad vendida", "quantity", "qty"] },
  { key: "order", label: "Folio", aliases: ["pedido", "ticket", "factura", "no. de venta", "numero de venta", "orden", "order_id", "folio venta", "documento"] },
];

export const GOAL_FIELDS = [
  { key: "branch", label: "Sucursal", required: true, aliases: ["tienda", "branch", "branch_name", "plaza", "punto de venta", "local"] },
  { key: "month", label: "Mes", required: true, aliases: ["periodo", "período", "fecha", "month", "mes de la meta"] },
  { key: "goal", label: "Meta", required: true, aliases: ["objetivo", "presupuesto", "meta de ventas", "meta mensual", "target", "cuota"] },
];

function autoMapFor(fields, headers) {
  const { mapping } = matchColumns(headers, fields);
  const missingRequired = fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
  return { mapping, missingRequired };
}
export const autoMapSales = (headers) => autoMapFor(SALES_FIELDS, headers);
export const autoMapGoals = (headers) => autoMapFor(GOAL_FIELDS, headers);

/** Valid when every required field has a column and no header is used twice. */
export function mappingIsValid(fields, mapping) {
  const used = Object.values(mapping).filter(Boolean);
  return fields.filter((f) => f.required).every((f) => mapping[f.key]) && new Set(used).size === used.length;
}

/** Does this table look like a goals file (branch + month + goal) rather than a sales file? */
export function looksLikeGoals(headers) {
  const m = autoMapGoals(headers);
  const s = autoMapSales(headers);
  return m.missingRequired.length === 0 && (s.missingRequired.length > 0 || !s.mapping.product);
}
