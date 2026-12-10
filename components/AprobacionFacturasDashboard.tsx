"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, Database, FileCheck, Filter, RefreshCw, Search } from "lucide-react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import ShareList from "@/components/dashboard/ShareList";
import TablePager from "@/components/dashboard/TablePager";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatDateTime, formatNumber } from "@/lib/dashboard/format";
import { invoiceApprovalNavigation } from "@/lib/dashboard/navigation";
import { toOptions } from "@/lib/dashboard/options";
import type { InvoiceApprovalFilterOptions, InvoiceApprovalPayload, InvoiceApprovalRow, InvoiceApprovalSummary } from "@/lib/aprobacion-facturas/types";

const pageSize = 50;

type ListKey = "estado" | "gestion" | "responsable" | "digitadoPor";
type RangeKey = "diasAprobacionMin" | "diasAprobacionMax" | "diasCausacionMin" | "diasCausacionMax";
type Filters = { desde: string; hasta: string } & Record<ListKey, string[]> & Record<RangeKey, string>;

// Sin valores por defecto: el Power BI no guarda selección en sus segmentadores.
const emptyFilters: Filters = {
  desde: "", hasta: "", estado: [], gestion: [], responsable: [], digitadoPor: [],
  diasAprobacionMin: "", diasAprobacionMax: "", diasCausacionMin: "", diasCausacionMax: "",
};

const listFields: Array<{ key: ListKey; label: string; emptyLabel: string; option: keyof InvoiceApprovalFilterOptions }> = [
  { key: "estado", label: "Estado de aprobación", emptyLabel: "Todos los estados", option: "estados" },
  { key: "gestion", label: "Gestión de Contabilidad", emptyLabel: "Todas las gestiones", option: "gestiones" },
  { key: "responsable", label: "Responsable", emptyLabel: "Todos los responsables", option: "responsables" },
  { key: "digitadoPor", label: "Digitado por", emptyLabel: "Todos los digitadores", option: "digitadores" },
];

const rangeFields: Array<{ label: string; min: RangeKey; max: RangeKey }> = [
  { label: "Días de aprobación", min: "diasAprobacionMin", max: "diasAprobacionMax" },
  { label: "Días de causación", min: "diasCausacionMin", max: "diasCausacionMax" },
];

const emptyOptions: InvoiceApprovalFilterOptions = { estados: [], gestiones: [], responsables: [], digitadores: [] };

function sameFilters(a: Filters, b: Filters) {
  return (Object.keys(a) as Array<keyof Filters>).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

function toParams(filters: Filters, page: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (filters.desde) params.set("desde", filters.desde);
  if (filters.hasta) params.set("hasta", filters.hasta);
  for (const { key } of listFields) for (const value of filters[key]) params.append(key, value);
  for (const { min, max } of rangeFields) {
    if (filters[min].trim()) params.set(min, filters[min].trim());
    if (filters[max].trim()) params.set(max, filters[max].trim());
  }
  return params;
}

// Las fechas llegan como AAAA-MM-DD (día de Colombia).
const shortDate = new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
function formatDay(value: string | null) {
  return value ? shortDate.format(new Date(`${value}T00:00:00Z`)).replace(".", "") : "—";
}

function formatDays(value: number | null) {
  if (value === null) return "—";
  return `${formatNumber(value)} ${Math.abs(value) === 1 ? "día" : "días"}`;
}

// La app guarda algunos nombres de proveedor con entidades HTML ("INSTRUMENTOS &amp; PARTES").
const entities: Record<string, string> = { "&amp;": "&", "&quot;": "\"", "&#39;": "'", "&lt;": "<", "&gt;": ">" };
function decodeEntities(value: string | null) {
  return value ? value.replace(/&(amp|quot|#39|lt|gt);/g, (match) => entities[match] ?? match) : "—";
}

async function fetchInvoices(params: URLSearchParams) {
  const response = await fetch(`/api/aprobacion-facturas?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<InvoiceApprovalPayload & { error?: string }>(response, "La consulta de facturas");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar las facturas.");
  return payload;
}

function StatusChip({ value }: { value: string | null }) {
  const tone = value === "Por Aprobar" ? "warning" : value === "Rechazado" ? "danger" : value ? "success" : "neutral";
  return <span className={`ia-status ${tone}`}>{value ?? "Sin estado"}</span>;
}

export default function AprobacionFacturasDashboard() {
  const [rows, setRows] = useState<InvoiceApprovalRow[]>([]);
  const [summary, setSummary] = useState<InvoiceApprovalSummary | null>(null);
  const [options, setOptions] = useState<InvoiceApprovalFilterOptions>(emptyOptions);
  const [pagination, setPagination] = useState({ page: 1, pageSize, total: 0, totalPages: 1 });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draftFilters, setDraftFilters] = useState<Filters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(emptyFilters);

  const loadData = useCallback(async (filters: Filters, targetPage: number) => {
    setLoading(true);
    try {
      const payload = await fetchInvoices(toParams(filters, targetPage));
      setRows(payload.rows);
      setSummary(payload.summary);
      setOptions(payload.filterOptions);
      setPagination(payload.pagination);
      setUpdatedAt(payload.updatedAt);
      setError("");
    } catch (loadError) {
      setRows([]);
      setSummary(null);
      setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar la información.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(emptyFilters, 1); }, [loadData]);

  const hasPendingFilters = !sameFilters(draftFilters, appliedFilters);
  const isFiltered = !sameFilters(appliedFilters, emptyFilters) || !sameFilters(draftFilters, emptyFilters);
  const listOptions = useMemo(() => Object.fromEntries(listFields.map(({ key, option }) => [key, toOptions(options[option])])) as Record<ListKey, ReturnType<typeof toOptions>>, [options]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setAppliedFilters(draftFilters);
    void loadData(draftFilters, 1);
  };
  const resetFilters = () => {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    void loadData(emptyFilters, 1);
  };
  const changePage = (targetPage: number) => {
    if (targetPage < 1 || targetPage > pagination.totalPages || targetPage === pagination.page) return;
    void loadData(appliedFilters, targetPage);
  };
  const updateText = (key: "desde" | "hasta" | RangeKey) => (value: string) => setDraftFilters((current) => ({ ...current, [key]: value }));
  const updateList = (key: ListKey) => (values: string[]) => setDraftFilters((current) => ({ ...current, [key]: values }));

  const responsibleItems = (summary?.porResponsable ?? []).map((item) => ({ name: item.responsable, value: item.facturas }));

  return <DashboardShell navigation={invoiceApprovalNavigation} activeHref="/aprobacion-facturas" title="Facturas sin aprobar" className="ia-shell">
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> CONTABILIDAD</div><h1>Facturas sin aprobar</h1><p>Estado de aprobación de las facturas de proveedores, con los días que tardó cada una en aprobarse desde su registro y en causarse desde su aprobación.</p></div></div>

    <form className="billing-filterbar" onSubmit={applyFilters}>
      <div className="billing-filterbar-primary">
        <label><CalendarDays size={15} /><span>Registro desde</span><input type="date" value={draftFilters.desde} max={draftFilters.hasta || undefined} onChange={(event) => updateText("desde")(event.target.value)} /></label>
        <label><span>Hasta</span><input type="date" value={draftFilters.hasta} min={draftFilters.desde || undefined} onChange={(event) => updateText("hasta")(event.target.value)} /></label>
        <div className="billing-filter-actions"><button className="billing-reset-button" type="button" onClick={resetFilters} disabled={loading || !isFiltered}>Limpiar</button><button className="billing-primary-button" type="submit" disabled={loading || !hasPendingFilters}>Aplicar filtros</button></div>
      </div>
      <div className="billing-advanced-filters ia-advanced-filters">
        <div className="billing-advanced-filters-heading"><div><Filter size={15} /><span>Más filtros</span></div></div>
        {listFields.map(({ key, label, emptyLabel }) => <MultiSelectFilter key={key} label={label} values={draftFilters[key]} options={listOptions[key]} emptyLabel={emptyLabel} onChange={updateList(key)} disabled={loading && !options.estados.length} />)}
        {rangeFields.map(({ label, min, max }) => <fieldset key={label} className="ia-range">
          <legend>{label}</legend>
          <label><span>Desde</span><input type="number" inputMode="numeric" step={1} value={draftFilters[min]} onChange={(event) => updateText(min)(event.target.value)} aria-label={`${label}: mínimo`} /></label>
          <label><span>Hasta</span><input type="number" inputMode="numeric" step={1} value={draftFilters[max]} onChange={(event) => updateText(max)(event.target.value)} aria-label={`${label}: máximo`} /></label>
        </fieldset>)}
        <div className="billing-advanced-filters-footer">{hasPendingFilters && <span>Hay cambios sin aplicar</span>}<button className="billing-primary-button" type="submit" disabled={loading || !hasPendingFilters}>Aplicar filtros</button></div>
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(appliedFilters, 1)}>Reintentar</button></div>}

    <div className="ia-metric-row">{loading && !summary ? <MetricSkeleton /> : <MetricCard label="Facturas" value={summary ? formatNumber(summary.facturas) : "—"} detail="Registradas según los filtros" icon={FileCheck} />}</div>

    <div className="ia-two-column-grid">
      <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">RESPONSABLES</span><h2>Facturas por responsable de autorizar</h2></div></div>
        {loading && !summary ? <div className="billing-zone-skeleton"><span /><span /><span /></div> : <div className="ia-scroll-list"><ShareList items={responsibleItems} emptyText="No hay facturas para los filtros seleccionados." shareLabel="de las facturas" formatValue={formatNumber} /></div>}
      </section>
      <section className="billing-panel ia-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">DIGITADORES</span><h2>Máximo de días de causación por digitador</h2><p>El mayor tiempo entre la aprobación y el procesado de cada persona; sin las facturas sin digitador.</p></div></div>
        <div className="billing-table-scroll"><table className="billing-data-table"><thead><tr><th>Digitado por</th><th className="align-right">Máximo</th></tr></thead><tbody>
          {loading && !summary ? Array.from({ length: 4 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={2}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : summary?.maxCausacionPorDigitador.length ? summary.maxCausacionPorDigitador.map((item) => <tr key={item.digitadoPor}><td>{item.digitadoPor}</td><td className="align-right number-cell">{formatDays(item.maxDias)}</td></tr>) : <tr><td colSpan={2} className="billing-table-state"><strong>Sin facturas causadas para los filtros seleccionados</strong></td></tr>}
        </tbody></table></div>
      </section>
    </div>

    <section className="billing-panel ia-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">DETALLE</span><h2>Facturas</h2><p>{formatNumber(pagination.total)} facturas · de la más reciente a la más antigua por fecha de registro</p></div><div className="billing-table-actions"><button className="billing-secondary-button small" onClick={() => void loadData(appliedFilters, pagination.page)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></div></div>
      <div className="billing-table-scroll"><table className="billing-data-table ia-invoice-table"><thead><tr><th>Proveedor</th><th>Factura</th><th>Registro</th><th>Aprobación</th><th className="align-right">Días de aprobación</th><th>Procesado</th><th className="align-right">Días de causación</th><th>Digitado por</th><th>Responsable</th><th>Estado</th></tr></thead><tbody>
        {loading ? Array.from({ length: 6 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={10}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : rows.length ? rows.map((row) => <tr key={row.id}>
          <td><span className="billing-group-cell">{decodeEntities(row.proveedor)}</span></td>
          <td><strong className="billing-docnum">{row.nroFactura ?? "—"}</strong></td>
          <td>{formatDay(row.creado)}</td>
          <td>{formatDay(row.fechaAprobacion)}</td>
          <td className="align-right number-cell">{formatDays(row.diasAprobacion)}</td>
          <td>{formatDay(row.fechaProcesado)}</td>
          <td className={`align-right number-cell ${row.diasCausacion !== null && row.diasCausacion < 0 ? "ia-negative" : ""}`}>{formatDays(row.diasCausacion)}</td>
          <td>{row.digitadoPor ?? "—"}</td>
          <td>{row.responsable ?? "—"}</td>
          <td><StatusChip value={row.estado} /></td>
        </tr>) : <tr><td colSpan={10} className="billing-table-state"><Search size={22} /><strong>No encontramos facturas</strong><span>Prueba cambiando los filtros.</span></td></tr>}
      </tbody></table></div>
      <TablePager shown={rows.length} total={pagination.total} page={pagination.page} totalPages={pagination.totalPages} loading={loading} noun="facturas" onPageChange={changePage} />
    </section>

    <footer className="billing-footer"><span>{updatedAt ? `Datos de la app de Contabilidad consultados ${formatDateTime(updatedAt)}` : "Datos en vivo de la app de Contabilidad"}</span><span>Firplak · Portal interno</span></footer>
  </DashboardShell>;
}
