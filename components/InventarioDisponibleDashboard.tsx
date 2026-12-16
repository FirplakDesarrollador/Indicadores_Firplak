"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Database, Download, FlaskConical, Info, MapPin, Package, RefreshCw, Search, Store, Tags, TriangleAlert, Warehouse } from "lucide-react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import ShareList from "@/components/dashboard/ShareList";
import TablePager from "@/components/dashboard/TablePager";
import VerticalBars from "@/components/inventario-disponible/VerticalBars";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatNumber } from "@/lib/dashboard/format";
import { inventoryNavigation } from "@/lib/dashboard/navigation";
import { inventoryExportFileName, roomTypeLabels } from "@/lib/inventario-disponible/download";
import type { InventoryFilterOptions, InventoryPayload, InventoryRow, InventorySheet, InventorySummary } from "@/lib/inventario-disponible/types";

type Filters = { family: string; toc: string; city: string; roomType: string; warehouse: string; code: string; description: string };

const all = "Todos";
const pageSize = 50;
// La tabla se recarga cada 15 minutos; con tres ciclos sin cambio la carga automática probablemente se detuvo.
const staleAfterMinutes = 45;
const initialFilters: Filters = { family: all, toc: all, city: all, roomType: all, warehouse: all, code: "", description: "" };

const sheetTabs: Array<{ id: InventorySheet; label: string }> = [
  { id: "PT-01", label: "PT-01" },
  { id: "SALA", label: "Salas" },
];

// Significado de los tipos TOC (validado con el dueño del informe, ficha sección 1).
const tocLabels: Record<string, string> = {
  MTOSTD: "Hecho a pedido",
  MTS: "Hecho para stock",
  PTO: "Comprado o comercializado a pedido",
  PTS: "Comprado o comercializado desde stock",
};

const quantity = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const updatedFormat = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

function formatQuantity(value: number) { return quantity.format(value); }
function formatUpdated(value: string) { return updatedFormat.format(new Date(value)).replace(",", ""); }
function formatUnits(value: number) { return `${quantity.format(value)} u`; }
const tocName = (value: string) => (tocLabels[value] ? `${value} · ${tocLabels[value]}` : value);

function normalizeFilters(filters: Filters): Filters {
  return { ...filters, code: filters.code.trim(), description: filters.description.trim() };
}

function sameFilters(a: Filters, b: Filters) {
  return (Object.keys(a) as Array<keyof Filters>).every((key) => a[key] === b[key]);
}

function inventoryParams(filters: Filters, sheet: InventorySheet, page?: number) {
  const params = new URLSearchParams({ tipoHoja: sheet });
  if (page) {
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
  }
  if (filters.family !== all) params.set("familia", filters.family);
  if (filters.toc !== all) params.set("tipoToc", filters.toc);
  if (sheet === "SALA") {
    if (filters.city !== all) params.set("ciudad", filters.city);
    if (filters.roomType !== all) params.set("tipoSala", filters.roomType);
    if (filters.warehouse !== all) params.set("bodega", filters.warehouse);
  }
  if (filters.code) params.set("codigo", filters.code);
  if (filters.description) params.set("descripcion", filters.description);
  return params;
}

function ageLabel(minutes: number) {
  if (minutes < 1) return "hace menos de un minuto";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return `hace ${hours} h${rest ? ` ${rest} min` : ""}`;
  const days = Math.floor(hours / 24);
  return `hace ${days} ${days === 1 ? "día" : "días"}`;
}

function toShareItems(items: Array<{ name: string; items: number; units: number }>) {
  return items.map((item) => ({ name: item.name, value: item.units, detail: `${formatNumber(item.items)} ${item.items === 1 ? "referencia" : "referencias"}` }));
}

export default function InventarioDisponibleDashboard() {
  const [sheet, setSheet] = useState<InventorySheet>("PT-01");
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [filterOptions, setFilterOptions] = useState<InventoryFilterOptions | null>(null);
  const [pagination, setPagination] = useState({ page: 1, pageSize, total: 0, totalPages: 1 });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [minutesOld, setMinutesOld] = useState<number | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Los filtros se editan como borrador y solo consultan la API al aplicarlos (botón, lupa o Enter).
  const [appliedFilters, setAppliedFilters] = useState<Filters>(initialFilters);
  const [draftFilters, setDraftFilters] = useState<Filters>(initialFilters);

  const isRooms = sheet === "SALA";

  const loadData = useCallback(async (targetPage = 1) => {
    setLoading(true);
    try {
      const params = inventoryParams(appliedFilters, sheet, targetPage);
      const response = await fetch(`/api/inventario-disponible?${params.toString()}`, { cache: "no-store" });
      const payload = await readJsonPayload<InventoryPayload & { error?: string }>(response, "La API del inventario disponible");
      if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar el inventario disponible.");
      if (!payload.summary) throw new Error("La API necesita actualizarse para devolver el inventario disponible.");

      setRows(payload.rows);
      setSummary(payload.summary);
      setFilterOptions(payload.filterOptions ?? null);
      setPagination(payload.pagination ?? { page: targetPage, pageSize, total: payload.rows.length, totalPages: 1 });
      setUpdatedAt(payload.updatedAt ?? null);
      setMinutesOld(payload.updatedAt ? Math.max(0, Math.round((Date.now() - new Date(payload.updatedAt).getTime()) / 60000)) : null);
      setIsDemo(payload.source === "demo");
      setError("");
    } catch (loadError) {
      setRows([]);
      setSummary(null);
      setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar la información.");
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, sheet]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(1), 250);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const hasPendingFilters = !sameFilters(normalizeFilters(draftFilters), appliedFilters);
  const families = useMemo(() => filterOptions?.families ?? [], [filterOptions]);
  const tocTypes = useMemo(() => filterOptions?.tocTypes ?? [], [filterOptions]);
  const cities = useMemo(() => filterOptions?.cities ?? [], [filterOptions]);
  // Las bodegas dependen de la ciudad y del tipo de sala elegidos.
  const warehousesFor = useCallback((city: string, roomType: string) => (filterOptions?.warehouses ?? []).filter((warehouse) =>
    (city === all || warehouse.city === city) && (roomType === all || warehouse.roomType === roomType)), [filterOptions]);
  const warehouseOptions = useMemo(() => warehousesFor(draftFilters.city, draftFilters.roomType), [warehousesFor, draftFilters.city, draftFilters.roomType]);

  const updateDraft = (key: keyof Filters) => (value: string) => setDraftFilters((current) => {
    const next = { ...current, [key]: value };
    // Al cambiar ciudad o tipo de sala se limpia la bodega que ya no corresponde.
    if ((key === "city" || key === "roomType") && next.warehouse !== all && !warehousesFor(next.city, next.roomType).some((warehouse) => warehouse.code === next.warehouse)) next.warehouse = all;
    return next;
  });
  const resetFilters = () => { setDraftFilters(initialFilters); setAppliedFilters(initialFilters); };
  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFilters = normalizeFilters(draftFilters);
    setDraftFilters(nextFilters);
    if (!sameFilters(nextFilters, appliedFilters)) setAppliedFilters(nextFilters);
  };
  const changeSheet = (next: InventorySheet) => {
    if (next === sheet) return;
    // Cada hoja tiene sus propios catálogos: se limpian los filtros y las opciones de la hoja anterior.
    setSheet(next);
    setFilterOptions(null);
    setDraftFilters(initialFilters);
    setAppliedFilters(initialFilters);
  };
  const changePage = (targetPage: number) => {
    if (targetPage < 1 || targetPage > pagination.totalPages || targetPage === pagination.page) return;
    setPagination((current) => ({ ...current, page: targetPage }));
    void loadData(targetPage);
  };

  const stale = minutesOld !== null && minutesOld > staleAfterMinutes;
  const tableColumns = isRooms ? 7 : 4;
  const hasFilters = !sameFilters(appliedFilters, initialFilters);
  const exportParams = inventoryParams(appliedFilters, sheet);
  const exportHref = `/api/inventario-disponible/export?${exportParams.toString()}`;
  const exportName = inventoryExportFileName(sheet);

  const description = `${isRooms ? "Unidades disponibles en las salas de Medellín, Cali y Bogotá, separadas en sala disponible y sala exhibición." : "Unidades de producto terminado disponibles en la bodega PT-01 para los artículos que se venden."} Disponible es lo que hay en existencias menos lo comprometido.`;
  const reloadNote = "El inventario se recarga completo cada 15 minutos.";
  const staleNote = `Hace más de ${staleAfterMinutes} minutos que no se recarga: las cantidades pueden estar desactualizadas.`;
  const updateTooltip = stale ? `${reloadNote} ${staleNote}` : reloadNote;
  const unitsDetail = hasFilters ? "Suma del disponible con los filtros aplicados" : isRooms ? "Suma del disponible en todas las salas" : "Suma del disponible en la bodega PT-01";
  const updateText = loading && !updatedAt ? "Consultando…" : updatedAt ? `Última actualización: ${formatUpdated(updatedAt)}${minutesOld !== null ? ` · ${ageLabel(minutesOld)}` : ""}` : "Hora de actualización no disponible";

  return <DashboardShell navigation={inventoryNavigation} activeHref="/inventario-disponible" title="Inventario disponible" className="inventory-shell">
    <header className="inv-head">
      <div className="inv-title">
        <h1>Inventario disponible</h1>
        <button type="button" className="inv-info" title={description} aria-label={description}><Info size={15} /></button>
      </div>
      <p className={`inv-updated${stale ? " stale" : ""}`} role="status" aria-live="polite" title={updateTooltip}>
        <RefreshCw size={13} aria-hidden="true" />
        <span>{updatedAt ? <time dateTime={updatedAt}>{updateText}</time> : updateText}</span>
        {stale && <span className="inv-stale-badge" title={staleNote}><TriangleAlert size={12} aria-hidden="true" /> Desactualizado</span>}
      </p>
    </header>

    <div className={`inv-kpis${isRooms ? " three" : ""}`} aria-label="Resumen">{loading ? Array.from({ length: isRooms ? 3 : 2 }, (_, index) => <span key={index} className="inv-kpi inv-kpi-skeleton" />) : <>
      <div className="inv-kpi" title={unitsDetail}><span>Unidades disponibles</span><strong>{formatQuantity(summary?.units ?? 0)}</strong></div>
      <div className="inv-kpi" title="Artículos distintos con disponible mayor que cero"><span>Referencias</span><strong>{formatNumber(summary?.items ?? 0)}</strong></div>
      {isRooms && <div className="inv-kpi" title="Un artículo en varias salas cuenta una vez en referencias"><span>Registros</span><strong>{formatNumber(summary?.rows ?? 0)}</strong></div>}
    </>}</div>

    {isDemo && <div className="inv-demo-banner" role="note" title="Estas cifras son de ejemplo y no corresponden al inventario real. Se muestran porque la API de informes no está conectada en este entorno de desarrollo."><FlaskConical size={14} aria-hidden="true" /><strong>Datos de demostración</strong><span>No son cifras reales.</span></div>}

    <form className="inv-filterbar" onSubmit={applyFilters}>
      <div className="inv-tabs" role="tablist" aria-label="Hojas del inventario">{sheetTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={sheet === tab.id} className={sheet === tab.id ? "active" : ""} onClick={() => changeSheet(tab.id)}>{tab.label}</button>)}</div>
      <div className="inv-fields">
        <label><Tags size={13} /><span>Familia</span><select value={draftFilters.family} onChange={(event) => updateDraft("family")(event.target.value)}><option value={all}>Todas</option>{families.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label><Package size={13} /><span>Tipo TOC</span><select value={draftFilters.toc} onChange={(event) => updateDraft("toc")(event.target.value)}><option value={all}>Todos</option>{tocTypes.map((value) => <option key={value} value={value}>{tocName(value)}</option>)}</select></label>
        {isRooms && <>
          <label><MapPin size={13} /><span>Ciudad</span><select value={draftFilters.city} onChange={(event) => updateDraft("city")(event.target.value)}><option value={all}>Todas</option>{cities.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label><Store size={13} /><span>Tipo de sala</span><select value={draftFilters.roomType} onChange={(event) => updateDraft("roomType")(event.target.value)}><option value={all}>Todos</option>{Object.entries(roomTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label><Warehouse size={13} /><span>Bodega</span><select value={draftFilters.warehouse} onChange={(event) => updateDraft("warehouse")(event.target.value)}><option value={all}>Todas</option>{warehouseOptions.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} · {warehouse.name}</option>)}</select></label>
        </>}
        <div className="billing-search" role="search"><button className="billing-search-button" type="submit" aria-label="Buscar por código" disabled={loading}><Search size={13} /></button><input type="search" value={draftFilters.code} onChange={(event) => updateDraft("code")(event.target.value)} placeholder="Código" aria-label="Buscar por código del artículo" enterKeyHint="search" autoComplete="off" /></div>
        <div className="billing-search"><input type="search" value={draftFilters.description} onChange={(event) => updateDraft("description")(event.target.value)} placeholder="Descripción" aria-label="Buscar por descripción del artículo" enterKeyHint="search" autoComplete="off" /></div>
      </div>
      <div className="inv-filter-actions">
        {hasPendingFilters && <span>Sin aplicar</span>}
        <a className="billing-secondary-button small inv-download" href={exportHref} download={exportName} title="Descarga todas las filas de esta pestaña con los filtros ya aplicados, ordenadas por disponible"><Download size={13} aria-hidden="true" /> Descargar Excel</a>
        <button className="billing-reset-button" type="button" onClick={resetFilters}>Limpiar</button>
        <button className="billing-primary-button" type="submit" disabled={loading || !hasPendingFilters}>Aplicar filtros</button>
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(1)}>Reintentar</button></div>}

    <div className="inv-breakdown-grid">
      <section className="billing-panel inv-family-panel"><h2>Unidades por familia</h2>
        {loading ? <div className="billing-chart-skeleton inv-chart-skeleton"><span /><span /><span /></div> : <VerticalBars items={summary?.byFamily ?? []} emptyText="No hay inventario disponible para los filtros seleccionados." formatValue={formatUnits} />}
      </section>
      {isRooms && <section className="billing-panel inv-city-panel"><h2>Unidades por ciudad</h2>
        {loading ? <div className="billing-chart-skeleton"><span /><span /><span /></div> : <ShareList items={toShareItems(summary?.byCity ?? [])} emptyText="No hay inventario disponible para los filtros seleccionados." shareLabel="de las unidades" formatValue={formatUnits} />}
      </section>}
    </div>

    <section className="billing-panel inv-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">DETALLE</span><h2>{isRooms ? "Disponible por artículo y sala" : "Disponible por artículo"}</h2><p>{formatNumber(pagination.total)} {pagination.total === 1 ? "registro" : "registros"} · página {pagination.page} de {pagination.totalPages} · ordenado por disponible, de mayor a menor</p></div></div>
      <div className="billing-table-scroll inv-table-scroll"><table className={`billing-data-table inv-table${isRooms ? " rooms" : ""}`}><thead><tr>
        <th className="inv-article">Artículo</th>
        {isRooms && <><th>Bodega</th><th>Ciudad</th><th>Tipo de sala</th></>}
        <th>Tipo TOC</th><th>Familia</th><th className="inv-available align-right">Disponible</th>
      </tr></thead><tbody>
        {loading ? Array.from({ length: 6 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={tableColumns}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : rows.length ? rows.map((row) => <tr key={`${row.itemCode}|${row.warehouse}`}>
          <td className="inv-article"><strong className="billing-docnum">{row.itemCode}</strong><small className="inv-desc" title={row.item || undefined}>{row.item || "—"}</small></td>
          {isRooms && <><td><span className="billing-group-cell">{row.warehouse}</span><small>{row.warehouseName}</small></td><td>{row.city ?? "—"}</td><td>{row.roomType ? roomTypeLabels[row.roomType] ?? row.roomType : "—"}</td></>}
          <td>{row.tocType ? <span className="inv-chip" title={tocLabels[row.tocType]}>{row.tocType}</span> : "—"}</td>
          <td>{row.family ?? "—"}</td>
          <td className="inv-available align-right number-cell">{formatQuantity(row.available)}</td>
        </tr>) : <tr><td colSpan={tableColumns} className="billing-table-state"><Search size={22} /><strong>No encontramos artículos</strong><span>Prueba cambiando los filtros o el texto de búsqueda.</span></td></tr>}
      </tbody></table></div>
      <TablePager shown={rows.length} total={pagination.total} page={pagination.page} totalPages={pagination.totalPages} loading={loading} noun="registros" onPageChange={changePage} />
    </section>

    <footer className="billing-footer"><span>{isDemo ? "Datos de demostración, no son cifras reales" : "Foto del inventario disponible tomada de SAP · se recarga cada 15 minutos"}</span><span>Firplak · Portal interno</span></footer>
  </DashboardShell>;
}
