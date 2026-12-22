import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/dashboard/format";

// Páginas visibles: la primera, la última y dos vecinas de la actual; los saltos se marcan con «…».
function pageList(page: number, totalPages: number): Array<number | "gap"> {
  const pages = new Set([1, totalPages, page - 1, page, page + 1].filter((value) => value >= 1 && value <= totalPages));
  if (page <= 3) [2, 3, 4].forEach((value) => value <= totalPages && pages.add(value));
  if (page >= totalPages - 2) [totalPages - 3, totalPages - 2, totalPages - 1].forEach((value) => value >= 1 && pages.add(value));
  const sorted = [...pages].sort((a, b) => a - b);
  return sorted.flatMap((value, index) => (index > 0 && value - sorted[index - 1] > 1 ? ["gap" as const, value] : [value]));
}

// Paginador del inventario: registros mostrados, total de páginas y salto directo a cada página.
export default function InventoryPager({ shown, total, page, pageSize, totalPages, loading, onPageChange }: {
  shown: number;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  onPageChange: (page: number) => void;
}) {
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = total ? from + shown - 1 : 0;
  return <nav className="inv-pager" aria-label="Paginación de la tabla">
    <span className="inv-pager-info">
      <strong>{formatNumber(from)}–{formatNumber(to)}</strong> de {formatNumber(total)} registros
      <span className="inv-pager-sep" aria-hidden="true">·</span>
      Página <strong>{formatNumber(page)}</strong> de <strong>{formatNumber(totalPages)}</strong>
    </span>
    <div className="inv-pager-pages">
      <button type="button" onClick={() => onPageChange(page - 1)} disabled={loading || page <= 1} aria-label="Página anterior"><ChevronLeft size={14} /></button>
      {pageList(page, totalPages).map((item, index) => item === "gap"
        ? <span key={`gap-${index}`} className="inv-pager-gap" aria-hidden="true">…</span>
        : <button key={item} type="button" className={item === page ? "active" : ""} onClick={() => onPageChange(item)} disabled={loading} aria-label={`Página ${item}`} aria-current={item === page ? "page" : undefined}>{item}</button>)}
      <button type="button" onClick={() => onPageChange(page + 1)} disabled={loading || page >= totalPages} aria-label="Página siguiente"><ChevronRight size={14} /></button>
    </div>
  </nav>;
}
