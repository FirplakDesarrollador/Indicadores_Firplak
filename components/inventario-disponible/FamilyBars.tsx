import type { CSSProperties } from "react";
import { formatNumber, formatPercent } from "@/lib/dashboard/format";
import type { InventoryBreakdownItem } from "@/lib/inventario-disponible/types";

// Categorías (familias o ciudades) de mayor a menor en una grilla compacta: nombre, unidades y %,
// barra proporcional al máximo y referencias. rows fija cuántas filas ocupa la grilla en escritorio.
export default function FamilyBars({ items, emptyText, formatValue, rows = 2, label = "Unidades por familia" }: {
  items: InventoryBreakdownItem[];
  emptyText: string;
  formatValue: (value: number) => string;
  rows?: number;
  label?: string;
}) {
  const sorted = [...items].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, "es"));
  const total = sorted.reduce((sum, item) => sum + Math.max(item.units, 0), 0);
  const max = sorted.reduce((peak, item) => Math.max(peak, item.units), 0) || 1;
  if (!sorted.length || total <= 0) return <div className="billing-empty">{emptyText}</div>;

  // Las columnas se reparten según el número de categorías para ocupar exactamente `rows` filas.
  return <ol className="inv-rank" style={{ "--inv-rank-cols": Math.ceil(sorted.length / Math.max(rows, 1)) } as CSSProperties} aria-label={`${label}, de mayor a menor`}>
    {sorted.map((item) => {
      const units = Math.max(item.units, 0);
      const share = units / total;
      const references = `${formatNumber(item.items)} ${item.items === 1 ? "referencia" : "referencias"}`;
      const width = units > 0 ? Math.max((units / max) * 100, 1.5) : 0;
      return <li className="inv-rank-row" key={item.name} title={`${item.name}: ${formatValue(item.units)} · ${formatPercent(share)} de las unidades · ${references}`}>
        <span className="inv-rank-top"><strong>{item.name}</strong><span className="inv-rank-value"><strong>{formatValue(item.units)}</strong><small>{formatPercent(share)}</small></span></span>
        <span className="inv-rank-track" aria-hidden="true"><span style={{ width: `${width}%` }} /></span>
        <small className="inv-rank-refs">{references}</small>
      </li>;
    })}
  </ol>;
}
