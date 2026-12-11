"use client";

import { Fragment, type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { AlertCircle, Boxes, ChevronDown, ChevronRight, Download, Factory, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import FilterSelect from "@/components/dashboard/FilterSelect";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import TablePager from "@/components/dashboard/TablePager";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatPercent } from "@/lib/dashboard/format";
import { semaforoNavigation } from "@/lib/dashboard/navigation";
import { uniqueSorted } from "@/lib/dashboard/options";
import { colorLabel, colorLabels, colorTone, emptyFilters, missingDeliveryLabel, semaforoParams, type SemaforoFilters } from "@/lib/semaforo-produccion/filters";
import type { SemaforoIndicator, SemaforoPayload, SemaforoRow } from "@/lib/semaforo-produccion/types";

const quantity = (value: number | null) => value === null ? "—" : new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(value);
const percent = (value: number | null) => value === null ? "—" : formatPercent(value / 100);
const date = (value: string) => value ? new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`)) : "—";
function loadedDate(value: string | null) {
  if (!value) return "Corte no informado";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Corte no informado" : new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" }).format(parsed);
}

function ColorBadge({ value }: { value: string }) {
  return <span className={`semaforo-badge semaforo-tone-${colorTone(value)}`}><i aria-hidden="true" />{colorLabel(value) || "Sin dato"}</span>;
}

function IndicatorCard({ title, description, indicator }: { title: string; description: string; indicator: SemaforoIndicator }) {
  const order = Object.keys(colorLabels);
  const colors = Object.entries(indicator.byColor).sort(([a], [b]) => {
    const rank = (key: string) => order.includes(key) ? order.indexOf(key) : order.length;
    return rank(a) - rank(b) || a.localeCompare(b, "es");
  });
  return <article className="semaforo-indicator">
    <header><span className="semaforo-eyebrow">{title}</span><strong>{percent(indicator.pct)}</strong><p>{description}</p></header>
    <p className="semaforo-compliance"><span><b>{quantity(indicator.compliant)}</b> cumplieron</span><span><b>{quantity(indicator.nonCompliant)}</b> no cumplieron</span></p>
    <ul className="semaforo-colors">{colors.map(([color, total]) => <li key={color}><ColorBadge value={color} /><strong>{quantity(total)}</strong></li>)}</ul>
  </article>;
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3>{title}</h3><dl>{children}</dl></section>;
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children || "—"}</dd></div>;
}

function RowDetail({ row }: { row: SemaforoRow }) {
  return <div className="semaforo-row-detail">
    <DetailSection title="Orden y cantidades">
      <DetailField label="Pedido / cliente">{row.salesOrder ?? "—"} · {row.customer || "—"}</DetailField>
      <DetailField label="Artículo">{row.itemCode} · {row.itemName}</DetailField>
      <DetailField label="Planta / familia">{row.plant || "—"} · {row.family || "—"}</DetailField>
      <DetailField label="Estado / tipo de orden">{row.status || "—"} · {row.workOrderType || "—"}</DetailField>
      <DetailField label="Tipo de pedido / distribución">{row.orderType || "—"} · {quantity(row.distributionDays)} días</DetailField>
      <DetailField label="Bodega / lote">{row.warehouse || "—"} · {row.lotNumber || "—"}</DetailField>
      <DetailField label="Lote agrupado">{row.lot}</DetailField>
      <DetailField label="Cantidad total / pendiente">{quantity(row.plannedQty)} / {quantity(row.pendingQty)}</DetailField>
      <DetailField label="Pendiente del lote / disponible PT01">{quantity(row.lotPendingQty)} / {quantity(row.availablePt01)}</DetailField>
      <DetailField label="Creación">{date(row.createdAt)}</DetailField>
    </DetailSection>
    <DetailSection title="Liberación">
      <DetailField label="Semáforo"><ColorBadge value={row.releaseColor} /></DetailField>
      <DetailField label="Cumplimiento">{row.releaseCompliance}</DetailField>
      <DetailField label="Fecha recomendada">{date(row.recommendedReleaseDate)}</DetailField>
      <DetailField label="Fecha real">{date(row.releaseDate)}</DetailField>
      <DetailField label="Consumo / porcentaje">{quantity(row.releaseConsumption)} días · {percent(row.releasePct)}</DetailField>
    </DetailSection>
    <DetailSection title="Producción">
      <DetailField label="Semáforo"><ColorBadge value={row.productionColor} /></DetailField>
      <DetailField label="Cumplimiento">{row.plantCompliance}</DetailField>
      <DetailField label="Fecha ideal">{date(row.idealProductionDate)}</DetailField>
      <DetailField label="Cierre">{date(row.closeDate)}</DetailField>
      <DetailField label="Amortiguador">{quantity(row.buffer)} días hábiles</DetailField>
      <DetailField label="Consumo / porcentaje">{quantity(row.productionConsumption)} días · {percent(row.productionPct)}</DetailField>
    </DetailSection>
    <DetailSection title="Entrega Firplak y molde">
      <DetailField label="Semáforo"><ColorBadge value={row.firplakColor} /></DetailField>
      <DetailField label="Cumplimiento">{row.firplakCompliance}</DetailField>
      <DetailField label="Entrega del lote">{date(row.lotDueDate)}</DetailField>
      <DetailField label="Entrega recomendada">{date(row.recommendedDeliveryDate)}</DetailField>
      <DetailField label="Entrega prometida del ítem">{date(row.itemPromisedDate)}</DetailField>
      <DetailField label="Retraso / porcentaje">{quantity(row.firplakDelayDays)} días · {percent(row.firplakPct)}</DetailField>
      <DetailField label="Molde">{row.moldCode || "—"} · {row.mold || "—"}</DetailField>
      <DetailField label="Capacidad / carga del molde">{quantity(row.moldCapacity)} · {date(row.moldLoadDate)}</DetailField>
    </DetailSection>
  </div>;
}

const filterLabels: Record<keyof SemaforoFilters, string> = {
  search: "Buscar", planta: "Planta", familia: "Familia", tipoOrden: "Tipo de orden", estado: "Estado", bodega: "Bodega",
  colorLiberacion: "Color de liberación", colorProduccion: "Color de producción", colorFirplak: "Color de entrega Firplak",
  cumplimientoLiberacion: "Cumplimiento de liberación", cumplimientoPlanta: "Cumplimiento de planta", cumplimientoFirplak: "Cumplimiento Firplak",
  fechaEntregaDesde: "Entrega desde", fechaEntregaHasta: "Entrega hasta",
};

export default function SemaforoProduccionDashboard() {
  const [draft, setDraft] = useState<SemaforoFilters>({ ...emptyFilters });
  const [filters, setFilters] = useState<SemaforoFilters>({ ...emptyFilters });
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<SemaforoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const downloadController = useRef<AbortController | null>(null);

  useEffect(() => () => downloadController.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setData(null); setExpanded(null);
    (async () => {
      try {
        const response = await fetch(`/api/semaforo-produccion?${semaforoParams(filters, page)}`, { cache: "no-store", signal: controller.signal });
        const payload = await readJsonPayload<SemaforoPayload>(response, "El semáforo de producción");
        if (!response.ok) throw new Error(payload.error || "No fue posible consultar el semáforo.");
        if (!Array.isArray(payload.rows) || !payload.summary?.release || !payload.summary?.production || !payload.summary?.firplak || !Array.isArray(payload.summary.byPlant) || !payload.pagination) {
          throw new Error("La respuesta del semáforo está incompleta. Intenta de nuevo.");
        }
        if (!controller.signal.aborted) setData(payload);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "No fue posible consultar el semáforo.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [filters, page, refresh]);

  const change = (key: keyof SemaforoFilters, value: string) => setDraft(current => ({ ...current, [key]: value }));
  const dirty = Object.keys(emptyFilters).some(key => draft[key as keyof SemaforoFilters] !== filters[key as keyof SemaforoFilters]);
  const appliedEntries = Object.entries(filters).filter(([, value]) => value) as Array<[keyof SemaforoFilters, string]>;

  function apply(event: FormEvent) {
    event.preventDefault();
    setPage(1); setFilters({ ...draft, search: draft.search.trim() }); setDownloadError("");
  }

  function clear() {
    setDraft({ ...emptyFilters }); setFilters({ ...emptyFilters }); setPage(1); setDownloadError("");
  }

  function removeFilter(key: keyof SemaforoFilters) {
    setFilters(current => ({ ...current, [key]: "" }));
    setDraft(current => ({ ...current, [key]: "" })); setPage(1);
  }

  async function download() {
    const controller = new AbortController();
    downloadController.current = controller;
    setDownloading(true); setDownloadError("");
    try {
      const response = await fetch(`/api/semaforo-produccion/export?${semaforoParams(filters)}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) {
        const payload = await readJsonPayload<{ error?: string }>(response, "La descarga del semáforo");
        throw new Error(payload.error || "No fue posible descargar el archivo Excel.");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "semaforo-produccion.xlsx";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (caught) {
      if (!controller.signal.aborted) setDownloadError(caught instanceof Error ? caught.message : "No fue posible descargar el archivo Excel.");
    } finally {
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  // Catálogos completos de la API; respaldo solo para instalaciones anteriores sin filterOptions.
  function catalog(key: "plantas" | "familias" | "tiposOrden" | "estados" | "bodegas", rowKey: "plant" | "family" | "workOrderType" | "status" | "warehouse") {
    return data?.filterOptions?.[key] ?? uniqueSorted((data?.rows ?? []).map(row => row[rowKey]));
  }

  function select(key: keyof SemaforoFilters, values: string[]) {
    const options = uniqueSorted([...values, ...(draft[key] ? [draft[key]] : [])]).map(value => ({ value, label: key.startsWith("color") ? colorLabel(value) : value }));
    return <FilterSelect key={key} label={filterLabels[key]} value={draft[key]} emptyValue="" emptyLabel="Todos" options={options} onChange={value => change(key, value)} />;
  }

  const summary = data?.summary;
  return <DashboardShell navigation={semaforoNavigation} activeHref="/semaforo-produccion" title="Semáforo de producción" className="semaforo-shell">
    <div className="semaforo-report">
      <header className="semaforo-heading"><div><span className="semaforo-eyebrow">ÓRDENES DE FABRICACIÓN</span><h1>Semáforo de producción</h1><p>Liberación, avance de planta y entrega Firplak en una sola vista.</p></div>
        <button className="billing-secondary-button" disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Recargar</button>
      </header>
      <p className="semaforo-cutoff">{loading ? "Consultando el corte…" : data ? `Corte: ${loadedDate(data.loadedAt)} · Hora de Colombia` : "Sin corte disponible"}<span>Actualización programada cada hora de 6:00 a 20:00 y a las 00:05.</span></p>
      <form className="semaforo-filter-panel" onSubmit={apply}>
        <div className="semaforo-filters">
          <label className="semaforo-search"><span>Buscar OP, pedido, artículo, cliente o lote</span><input value={draft.search} maxLength={100} placeholder="Número, código o nombre" onChange={event => change("search", event.target.value)} /></label>
          {select("planta", catalog("plantas", "plant"))}
          {select("estado", catalog("estados", "status"))}
          <button className="billing-secondary-button" type="button" aria-expanded={showAdvanced} aria-controls="semaforo-advanced" onClick={() => setShowAdvanced(value => !value)}><SlidersHorizontal size={16} aria-hidden="true" /> {showAdvanced ? "Mostrar menos" : "Mostrar más"}</button>
          <button className="billing-primary-button" type="submit" disabled={!dirty || loading}><Search size={16} aria-hidden="true" /> Aplicar filtros</button>
          <button className="billing-reset-button" type="button" onClick={clear}>Limpiar</button>
        </div>
        <div className="semaforo-advanced" id="semaforo-advanced" hidden={!showAdvanced}>
          {select("familia", catalog("familias", "family"))}
          {select("tipoOrden", catalog("tiposOrden", "workOrderType"))}
          {select("bodega", catalog("bodegas", "warehouse"))}
          {select("colorLiberacion", ["BLACK", "RED", "YELLOW", "GREEN", "CYAN", "SIN DATO", missingDeliveryLabel])}
          {select("colorProduccion", ["BLACK", "RED", "YELLOW", "GREEN", "SIN DATO", "SIN LIBERAR"])}
          {select("colorFirplak", ["BLACK", "RED", "YELLOW", "GREEN", "CYAN", "SIN DATO", missingDeliveryLabel])}
          {select("cumplimientoLiberacion", ["Si cumplió", "No cumplió", "Sin liberar", "Sin fecha recomendada", missingDeliveryLabel])}
          {select("cumplimientoPlanta", ["Cumplió", "No Cumplió", "Sin Liberar", "Sin Entregar", "Sin fecha ideal"])}
          {select("cumplimientoFirplak", ["Cumplió", "No Cumplió", "Sin Liberar", "Sin Entregar", missingDeliveryLabel])}
          <label><span>Entrega desde</span><input type="date" value={draft.fechaEntregaDesde} max={draft.fechaEntregaHasta || undefined} onChange={event => change("fechaEntregaDesde", event.target.value)} /></label>
          <label><span>Entrega hasta</span><input type="date" value={draft.fechaEntregaHasta} min={draft.fechaEntregaDesde || undefined} onChange={event => change("fechaEntregaHasta", event.target.value)} /></label>
        </div>
        {dirty && <p className="semaforo-filter-note">Hay cambios sin aplicar. La consulta y el Excel usan los filtros aplicados.</p>}
      </form>
      {appliedEntries.length > 0 && <div className="semaforo-filter-chips" aria-label="Filtros aplicados">{appliedEntries.map(([key, value]) => <button key={key} onClick={() => removeFilter(key)} aria-label={`Quitar filtro ${filterLabels[key]}: ${value}`}>{filterLabels[key]}: {key.startsWith("color") ? colorLabel(value) : value}<span aria-hidden="true">×</span></button>)}</div>}
      {error && <div className="billing-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span><button onClick={() => setRefresh(value => value + 1)}>Reintentar</button></div>}
      {loading && <div role="status" aria-label="Cargando el semáforo"><div className="semaforo-metrics"><MetricSkeleton /><MetricSkeleton /></div><div className="semaforo-indicators">{[1, 2, 3].map(item => <div className="semaforo-indicator semaforo-loading-card" key={item}><span className="billing-skeleton billing-skeleton-label" /><span className="billing-skeleton billing-skeleton-value" /><span className="billing-skeleton semaforo-loading-block" /></div>)}</div><div className="billing-skeleton semaforo-loading-table" /></div>}
      {summary && <>
        <section className="semaforo-metrics" aria-label="Totales filtrados"><MetricCard label="Órdenes de fabricación" value={quantity(summary.ops)} detail="Todas las OP que cumplen los filtros" icon={Factory} /><MetricCard label="Unidades pendientes" value={quantity(summary.pendingQty)} detail="Cantidad pendiente de las OP filtradas" icon={Boxes} /></section>
        <section className="semaforo-indicators" aria-label="Los tres semáforos">
          <IndicatorCard title="Liberación" description="Liberación frente a la fecha recomendada." indicator={summary.release} />
          <IndicatorCard title="Producción" description="Cierre de planta dentro del amortiguador." indicator={summary.production} />
          <IndicatorCard title="Entrega Firplak" description="Cumplimiento de la fecha de entrega del lote." indicator={summary.firplak} />
        </section>
        <p className="semaforo-note">El porcentaje de cumplimiento considera solo OP cumplidas e incumplidas. Los colores muestran el consumo del amortiguador; las OP en curso o sin información no entran en ese porcentaje.</p>
        <section className="semaforo-panel" aria-labelledby="semaforo-plants-title"><div className="semaforo-panel-heading"><div><h2 id="semaforo-plants-title">Producción por planta</h2><p>Distribución de todas las OP filtradas, según su color de producción.</p></div></div>
          <div className="semaforo-scroll" tabIndex={0} role="region" aria-label="Tabla de producción por planta"><table className="semaforo-table semaforo-plants"><thead><tr><th scope="col">Planta</th><th scope="col">OP</th>{["BLACK", "RED", "YELLOW", "GREEN"].map(color => <th scope="col" key={color}><ColorBadge value={color} /></th>)}<th scope="col">Otros estados</th></tr></thead><tbody>
            {summary.byPlant.length === 0 ? <tr><td colSpan={7} className="semaforo-empty">No hay plantas para los filtros aplicados.</td></tr> : summary.byPlant.map(plant => <tr key={plant.plant}><th scope="row">{plant.plant || "Sin planta"}</th><td>{quantity(plant.ops)}</td><td>{quantity(plant.black)}</td><td>{quantity(plant.red)}</td><td>{quantity(plant.yellow)}</td><td>{quantity(plant.green)}</td><td>{quantity(plant.ops - plant.black - plant.red - plant.yellow - plant.green)}</td></tr>)}
          </tbody></table></div>
        </section>
      </>}
      {data && <section className="semaforo-panel" aria-labelledby="semaforo-detail-title">
        <div className="semaforo-panel-heading"><div><h2 id="semaforo-detail-title">Detalle de órdenes</h2><p>{quantity(data.pagination.total)} OP · Abre una orden para consultar fechas, consumos y molde.</p></div><button className="billing-secondary-button" onClick={download} disabled={downloading || data.pagination.total === 0}><Download size={16} aria-hidden="true" />{downloading ? "Descargando…" : "Descargar Excel"}</button></div>
        {downloadError && <div className="billing-alert" role="alert">{downloadError}<button onClick={download} disabled={downloading}>Reintentar descarga</button></div>}
        <div className="semaforo-scroll" tabIndex={0} role="region" aria-label="Tabla de órdenes de fabricación"><table className="semaforo-table semaforo-orders"><thead><tr><th scope="col">OP</th><th scope="col">Artículo / cliente</th><th scope="col">Planta / estado</th><th scope="col">Pendiente</th><th scope="col">Entrega lote</th><th scope="col">Liberación</th><th scope="col">Producción</th><th scope="col">Entrega Firplak</th></tr></thead><tbody>
          {data.rows.length === 0 ? <tr><td colSpan={8} className="semaforo-empty">No hay órdenes con estos filtros. Prueba otra selección o limpia los filtros.</td></tr> : data.rows.map(row => <Fragment key={row.docEntry}>
            <tr><th scope="row"><button className="semaforo-expand" aria-expanded={expanded === row.docEntry} aria-controls={`semaforo-op-${row.docEntry}`} aria-label={`${expanded === row.docEntry ? "Cerrar" : "Ver"} detalle de OP ${row.opNumber}`} onClick={() => setExpanded(current => current === row.docEntry ? null : row.docEntry)}>{expanded === row.docEntry ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}{row.opNumber}</button><small>{row.workOrderType || "Sin tipo"}</small></th>
              <td><strong>{row.itemCode}</strong><span>{row.itemName || "—"}</span><small>{row.customer || "Sin cliente"}</small></td>
              <td>{row.plant || "Sin planta"}<small>{row.status || "—"}</small></td><td className="semaforo-number">{quantity(row.pendingQty)}</td><td>{date(row.lotDueDate)}</td>
              <td><ColorBadge value={row.releaseColor} /><small>{row.releaseCompliance || "—"}</small></td><td><ColorBadge value={row.productionColor} /><small>{row.plantCompliance || "—"}</small></td><td><ColorBadge value={row.firplakColor} /><small>{row.firplakCompliance || "—"}</small></td>
            </tr>
            <tr id={`semaforo-op-${row.docEntry}`} hidden={expanded !== row.docEntry}><td colSpan={8}>{expanded === row.docEntry && <RowDetail row={row} />}</td></tr>
          </Fragment>)}
        </tbody></table></div>
        <p className="semaforo-page-label" aria-live="polite">Página {data.pagination.page} de {Math.max(1, data.pagination.totalPages)}</p>
        <TablePager shown={data.rows.length} total={data.pagination.total} page={data.pagination.page} totalPages={data.pagination.totalPages} loading={loading} noun="órdenes" onPageChange={setPage} />
      </section>}
    </div>
  </DashboardShell>;
}
