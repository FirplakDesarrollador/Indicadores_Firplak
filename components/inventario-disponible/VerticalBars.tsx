import { formatNumber, formatPercent } from "@/lib/dashboard/format";
import type { InventoryBreakdownItem } from "@/lib/inventario-disponible/types";

// Columnas verticales, de mayor a menor. Con muchas familias la fila se desplaza en horizontal.
export default function VerticalBars({ items, emptyText, formatValue }: {
  items: InventoryBreakdownItem[];
  emptyText: string;
  formatValue: (value: number) => string;
}) {
  const sorted = [...items].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, "es"));
  const total = sorted.reduce((sum, item) => sum + Math.max(item.units, 0), 0);
  const max = sorted.reduce((peak, item) => Math.max(peak, item.units), 0) || 1;
  if (!sorted.length || total <= 0) return <div className="billing-empty">{emptyText}</div>;

  return <div className="inv-columns" role="list" aria-label="Unidades por familia, de mayor a menor">
    {sorted.map((item) => {
      const share = Math.max(item.units, 0) / total;
      const references = `${formatNumber(item.items)} ${item.items === 1 ? "referencia" : "referencias"}`;
      const tooltip = `${item.name}: ${formatValue(item.units)} · ${formatPercent(share)} de las unidades · ${references}`;
      return <div className="inv-column" key={item.name} role="listitem" title={tooltip}>
        <span className="inv-column-value">{formatValue(item.units)}</span>
        <span className="inv-column-share">{formatPercent(share)}</span>
        <div className="inv-column-plot" aria-hidden="true"><span style={{ height: `${Math.max(Math.round((Math.max(item.units, 0) / max) * 100), 4)}%` }} /></div>
        <span className="inv-column-label">{item.name}</span>
        <span className="inv-column-detail">{references}</span>
      </div>;
    })}
  </div>;
}
