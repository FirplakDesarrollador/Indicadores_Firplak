"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, Database, Download, FlaskConical, Hash, Info, Layers, MapPin, Package, RefreshCw, Search, Store, Tags, TriangleAlert, Warehouse } from "lucide-react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import InventoryPager from "@/components/inventario-disponible/InventoryPager";
import FamilyBars from "@/components/inventario-disponible/FamilyBars";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatNumber } from "@/lib/dashboard/format";
import { inventoryNavigation } from "@/lib/dashboard/navigation";
import { inventoryExportFileName, roomTypeLabels } from "@/lib/inventario-disponible/download";
import type { InventoryFilterOptions, InventoryPayload, InventoryRow, InventorySheet, InventorySummary } from "@/lib/inventario-disponible/types";

// Familia y tipo TOC admiten varios valores (lista vacía = todos).
type Filters = { family: string[]; toc: string[]; city: string; roomType: string; warehouse: string; code: string; description: string };
type TextKey = "city" | "roomType" | "warehouse" | "code" | "description";

const all = "Todos";
const pageSize = 50;
// La tabla se recarga cada 15 minutos; con tres ciclos sin cambio la carga automática probablemente se detuvo.
const staleAfterMinutes = 45;
const initialFilters: Filters = { family: [], toc: [], city: all, roomType: all, warehouse: all, code: "", description: "" };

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
  const sameList = (x: string[], y: string[]) => x.length === y.length && x.every((value) => y.includes(value));
  return sameList(a.family, b.family) && sameList(a.toc, b.toc)
    && (["city", "roomType", "warehouse", "code", "description"] as const).every((key) => a[key] === b[key]);
}

function inventoryParams(filters: Filters, sheet: InventorySheet, page?: number) {
  const params = new URLSearchParams({ tipoHoja: sheet });
  if (page) {
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
  }
  filters.family.forEach((value) => params.append("familia", value));
  filters.toc.forEach((value) => params.append("tipoToc", value));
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

  const updateList = (key: "family" | "toc") => (values: string[]) => setDraftFilters((current) => ({ ...current, [key]: values }));
  const familyOptions = useMemo(() => families.map((value) => ({ value, label: value })), [families]);
  const tocOptions = useMemo(() => tocTypes.map((value) => ({ value, label: tocName(value) })), [tocTypes]);
  const updateDraft = (key: TextKey) => (value: string) => setDraftFilters((current) => {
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
  const tableColumns = isRooms ? 8 : 5;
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
        <span className="inv-eyebrow">{isRooms ? "Salas · Medellín, Cali y Bogotá" : "Bodega PT-01 · Producto terminado"}</span>
        <div className="inv-title-row"><h1>Inventario disponible</h1><button type="button" className="inv-info" title={description} aria-label={description}><Info size={16} /></button></div>
      </div>
      <p className={`inv-updated${stale ? " stale" : ""}`} role="status" aria-live="polite" title={updateTooltip}>
        <RefreshCw size={13} aria-hidden="true" />
        <span>{updatedAt ? <time dateTime={updatedAt}>{updateText}</time> : updateText}</span>
        {stale && <span className="inv-stale-badge" title={staleNote}><TriangleAlert size={12} aria-hidden="true" /> Desactualizado</span>}
      </p>
    </header>

    <div className={`inv-kpis${isRooms ? " three" : ""}`} aria-label="Resumen">{loading ? Array.from({ length: isRooms ? 3 : 2 }, (_, index) => <span key={index} className="inv-kpi inv-kpi-skeleton" />) : <>
      <div className="inv-kpi"><span className="inv-kpi-icon" aria-hidden="true"><Boxes size={20} /></span><div className="inv-kpi-body"><span>Unidades disponibles</span><strong>{formatQuantity(summary?.units ?? 0)}</strong><small>{unitsDetail}</small></div></div>
      <div className="inv-kpi"><span className="inv-kpi-icon" aria-hidden="true"><Layers size={20} /></span><div className="inv-kpi-body"><span>Referencias</span><strong>{formatNumber(summary?.items ?? 0)}</strong><small>Artículos distintos con disponible mayor que cero</small></div></div>
      {isRooms && <div className="inv-kpi"><span className="inv-kpi-icon" aria-hidden="true"><Hash size={20} /></span><div className="inv-kpi-body"><span>Registros</span><strong>{formatNumber(summary?.rows ?? 0)}</strong><small>Un artículo en varias salas cuenta una vez en referencias</small></div></div>}
    </>}</div>

    {isDemo && <div className="inv-demo-banner" role="note" title="Estas cifras son de ejemplo y no corresponden al inventario real. Se muestran porque la API de informes no está conectada en este entorno de desarrollo."><FlaskConical size={14} aria-hidden="true" /><strong>Datos de demostración</strong><span>No son cifras reales.</span></div>}

    <form className="inv-filterbar" onSubmit={applyFilters}>
      <div className="inv-filter-top">
      <div className="inv-tabs" role="tablist" aria-label="Hojas del inventario">{sheetTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={sheet === tab.id} className={sheet === tab.id ? "active" : ""} onClick={() => changeSheet(tab.id)}>{tab.label}</button>)}</div>
      <div className="inv-filter-actions">
        {hasPendingFilters && <span className="inv-pending">Cambios sin aplicar</span>}
        <button className="inv-btn ghost" type="button" onClick={resetFilters}>Limpiar</button>
        <a className="inv-btn outline" href={exportHref} download={exportName} title="Descarga todas las filas de esta pestaña con los filtros ya aplicados, ordenadas por disponible"><Download size={15} aria-hidden="true" /> Descargar Excel</a>
        <button className="inv-btn primary" type="submit" disabled={loading || !hasPendingFilters}>Aplicar filtros</button>
      </div>
      </div>
      <div className={`inv-fields${isRooms ? " rooms" : ""}`}>
        <div className="inv-field inv-multi"><span className="inv-field-label" aria-hidden="true"><Tags size={13} />Familia</span><MultiSelectFilter label="Familia" values={draftFilters.family} options={familyOptions} emptyLabel="Todas" onChange={updateList("family")} /></div>
        <div className="inv-field inv-multi"><span className="inv-field-label" aria-hidden="true"><Package size={13} />Tipo TOC</span><MultiSelectFilter label="Tipo TOC" values={draftFilters.toc} options={tocOptions} emptyLabel="Todos" onChange={updateList("toc")} /></div>
        {isRooms && <>
          <label className="inv-field"><span className="inv-field-label"><MapPin size={13} aria-hidden="true" />Ciudad</span><select value={draftFilters.city} onChange={(event) => updateDraft("city")(event.target.value)}><option value={all}>Todas</option>{cities.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="inv-field"><span className="inv-field-label"><Store size={13} aria-hidden="true" />Tipo de sala</span><select value={draftFilters.roomType} onChange={(event) => updateDraft("roomType")(event.target.value)}><option value={all}>Todos</option>{Object.entries(roomTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="inv-field"><span className="inv-field-label"><Warehouse size={13} aria-hidden="true" />Bodega</span><select value={draftFilters.warehouse} onChange={(event) => updateDraft("warehouse")(event.target.value)}><option value={all}>Todas</option>{warehouseOptions.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} · {warehouse.name}</option>)}</select></label>
        </>}
        <label className="inv-field"><span className="inv-field-label"><Hash size={13} aria-hidden="true" />Código</span><span className="inv-input" role="search"><input type="search" value={draftFilters.code} onChange={(event) => updateDraft("code")(event.target.value)} placeholder="Buscar código" aria-label="Buscar por código del artículo" enterKeyHint="search" autoComplete="off" /><button className="inv-input-button" type="submit" aria-label="Buscar por código" disabled={loading}><Search size={14} /></button></span></label>
        <label className="inv-field"><span className="inv-field-label"><Search size={13} aria-hidden="true" />Descripción</span><span className="inv-input"><input type="search" value={draftFilters.description} onChange={(event) => updateDraft("description")(event.target.value)} placeholder="Buscar descripción" aria-label="Buscar por descripción del artículo" enterKeyHint="search" autoComplete="off" /></span></label>
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(1)}>Reintentar</button></div>}

    <div className="inv-breakdown-grid">
      {isRooms && <section className="billing-panel inv-city-panel"><div className="inv-panel-head"><span className="inv-eyebrow">Distribución</span><h2>Unidades por ciudad</h2></div>
        {loading ? <div className="billing-chart-skeleton inv-chart-skeleton"><span /><span /><span /></div> : <FamilyBars items={summary?.byCity ?? []} rows={1} label="Unidades por ciudad" emptyText="No hay inventario disponible para los filtros seleccionados." formatValue={formatUnits} />}
      </section>}
      {!isRooms && <section className="billing-panel inv-family-panel"><div className="inv-panel-head"><span className="inv-eyebrow">Distribución</span><h2>Unidades por familia</h2></div>
        {loading ? <div className="billing-chart-skeleton inv-chart-skeleton"><span /><span /><span /></div> : <FamilyBars items={summary?.byFamily ?? []} emptyText="No hay inventario disponible para los filtros seleccionados." formatValue={formatUnits} />}
      </section>}
    </div>

    <section className="billing-panel inv-table-panel"><div className="billing-table-heading"><div><span className="inv-eyebrow">Detalle</span><h2>{isRooms ? "Disponible por artículo y sala" : "Disponible por artículo"}</h2><p>{formatNumber(pagination.total)} {pagination.total === 1 ? "registro" : "registros"} · página {pagination.page} de {pagination.totalPages} · de mayor a menor disponible</p></div></div>
      <div className="billing-table-scroll inv-table-scroll"><table className={`billing-data-table inv-table${isRooms ? " rooms" : ""}`}><thead><tr>
        <th className="inv-code-col">Código artículo</th>
        <th className="inv-article">Descripción artículo</th>
        {isRooms && <><th>Bodega</th><th>Ciudad</th><th>Tipo de sala</th></>}
        <th className="inv-available align-right">Disponible</th><th>Tipo TOC</th><th>Familia</th>
      </tr></thead><tbody>
        {loading ? Array.from({ length: 6 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={tableColumns}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : rows.length ? rows.map((row) => <tr key={`${row.itemCode}|${row.warehouse}`}>
          <td className="inv-code-col"><span className="inv-code">{row.itemCode}</span></td>
          <td className="inv-article"><span className="inv-desc" title={row.item || undefined}>{row.item || "—"}</span></td>
          {isRooms && <><td><span className="billing-group-cell">{row.warehouse}</span><small>{row.warehouseName}</small></td><td>{row.city ?? "—"}</td><td>{row.roomType ? roomTypeLabels[row.roomType] ?? row.roomType : "—"}</td></>}
          <td className="inv-available align-right number-cell">{formatQuantity(row.available)}</td>
          <td>{row.tocType ? <span className="inv-chip" title={tocLabels[row.tocType]}>{row.tocType}</span> : "—"}</td>
          <td>{row.family ?? "—"}</td>
        </tr>) : <tr><td colSpan={tableColumns} className="billing-table-state"><Search size={22} /><strong>No encontramos artículos</strong><span>Prueba cambiando los filtros o el texto de búsqueda.</span></td></tr>}
      </tbody></table></div>
      <InventoryPager shown={rows.length} total={pagination.total} page={pagination.page} pageSize={pagination.pageSize} totalPages={pagination.totalPages} loading={loading} onPageChange={changePage} />
    </section>

    <footer className="billing-footer"><span>{isDemo ? "Datos de demostración, no son cifras reales" : "Foto del inventario disponible tomada de SAP · se recarga cada 15 minutos"}</span><span>Firplak · Portal interno</span></footer>
  </DashboardShell>;
}
