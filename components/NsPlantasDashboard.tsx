"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, Clock, Database, Factory, RefreshCw, Search, TriangleAlert, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, type TooltipProps, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import TablePager from "@/components/dashboard/TablePager";
import { chartColors, chartTooltipStyle } from "@/lib/brand";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { nsPlantsNavigation } from "@/lib/dashboard/navigation";
import { dateValue, formatDate, formatDateTime, formatMonthName, formatNumber, formatPercent } from "@/lib/dashboard/format";
import type { NsPlantsCompliance, NsPlantsPayload, NsPlantsRow, NsPlantsSummary, NsPlantsTotals } from "@/lib/ns-plantas/types";

type DashboardFilters = {
  year: string;
  month: string;
  day: string;
  plant: string;
  compliance: string;
  search: string;
};

const all = "Todos";
const detailPageSize = 50;
const lateOrdersPageSize = 10;
// Por debajo de la meta, hasta 5 puntos se muestra como "cerca de la meta" (ámbar); más abajo, rojo.
const nearTargetGap = 0.05;
const toneColors = { success: "#3D6E55", warning: "#8A6420", danger: "#9E4335", neutral: chartColors.secondary };

// Por defecto, el mes en curso (respuesta 7 de Manufactura). El detalle abre en las incumplidas, como la página "NS Ordenes".
function initialFiltersFor(isDetailView: boolean): DashboardFilters {
  const today = new Date();
  return {
    year: String(today.getFullYear()),
    month: String(today.getMonth() + 1),
    day: all,
    plant: all,
    compliance: isDetailView ? "incumplio" : all,
    search: "",
  };
}

function sameFilters(a: DashboardFilters, b: DashboardFilters) {
  return (Object.keys(a) as Array<keyof DashboardFilters>).every((key) => a[key] === b[key]);
}

const complianceLabels: Record<NsPlantsCompliance, string> = { cumplio: "Cumplió", incumplio: "Incumplió", enCurso: "En curso" };
const noReasonLabel = "Sin razón de atraso";

type Tone = keyof typeof toneColors;

function toneFor(value: number | null, target: number | null): Tone {
  if (value === null || target === null) return "neutral";
  if (value >= target) return "success";
  return value >= target - nearTargetGap ? "warning" : "danger";
}

const toneLabels: Record<Tone, string> = { success: "Cumple la meta", warning: "Cerca de la meta", danger: "Bajo la meta", neutral: "Sin órdenes medidas" };

function formatRate(value: number | null) {
  return value === null ? "—" : formatPercent(value);
}

function monthLabel(month: number) {
  const name = new Intl.DateTimeFormat("es-CO", { month: "short" }).format(new Date(2026, month - 1, 1)).replace(".", "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function fullDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", year: "numeric" }).format(dateValue(value)).replace(".", "");
}

function daysInMonth(year: string, month: string) {
  if (month === all) return 31;
  return new Date(Number(year), Number(month), 0).getDate();
}

function filtersToParams(filters: DashboardFilters, page: number, pageSize: number, isDetailView: boolean) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  const search = filters.search.trim();
  if (filters.year !== all) params.set("anio", filters.year);
  if (filters.month !== all) params.set("mes", filters.month);
  if (filters.day !== all) params.set("dia", filters.day);
  if (filters.plant !== all) params.set("planta", filters.plant);
  if (isDetailView) {
    if (filters.compliance !== all) params.set("cumplimiento", filters.compliance);
    if (search) params.set("search", search);
  } else {
    // El resumen lista las incumplidas de lo filtrado. El cumplimiento solo filtra las filas: tarjetas y gráficas no cambian.
    params.set("cumplimiento", "incumplio");
  }
  return params;
}

// Días calendario entre la fecha ideal y el cierre ajustado (o hoy, si sigue abierta).
function delayDays(row: NsPlantsRow) {
  if (!row.idealDate) return null;
  const end = row.adjustedCloseDate ? dateValue(row.adjustedCloseDate) : new Date();
  return Math.max(0, Math.floor((end.getTime() - dateValue(row.idealDate).getTime()) / 86_400_000));
}

async function fetchReport(params: URLSearchParams) {
  const response = await fetch(`/api/ns-plantas?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<NsPlantsPayload & { error?: string }>(response, "La API del nivel de servicio");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar el nivel de servicio de plantas.");
  if (!payload.summary) throw new Error("La API necesita actualizarse para devolver el nivel de servicio de plantas.");
  return payload;
}

function ChartTooltip({ active, payload, rows }: TooltipProps<number, string> & { rows: (data: Record<string, unknown>) => Array<[string, string]> }) {
  if (!active || !payload?.length) return null;
  const data = payload[0].payload as Record<string, unknown>;
  return <div style={chartTooltipStyle} className="ns-chart-tooltip"><strong>{String(data.title ?? "")}</strong>{rows(data).map(([name, value]) => <div key={name}><span>{name}</span><b>{value}</b></div>)}{data.hint ? <small>{String(data.hint)}</small> : null}</div>;
}

// Estado frente a la meta en la tabla por planta: color, icono y texto.
function TargetStatus({ value, target }: { value: number | null; target: number }) {
  const tone = toneFor(value, target);
  const Icon = tone === "success" ? CheckCircle2 : tone === "neutral" ? Clock : TriangleAlert;
  return <span className={`ns-status ${tone}`}><Icon size={14} />{toneLabels[tone]}</span>;
}

function ComplianceChip({ value }: { value: NsPlantsCompliance }) {
  const tone = value === "cumplio" ? "success" : value === "incumplio" ? "danger" : "neutral";
  const Icon = value === "cumplio" ? CheckCircle2 : value === "incumplio" ? TriangleAlert : Clock;
  return <span className={`ns-status ${tone}`}><Icon size={14} />{complianceLabels[value]}</span>;
}

// Tarjeta de nivel de servicio: el color va acompañado del texto del estado (la lectura no depende solo del color).
function ServiceCard({ title, totals, target, selected, general, onClick, detail }: { title: string; totals: NsPlantsTotals | null; target: number | null; selected: boolean; general?: boolean; onClick: () => void; detail?: string }) {
  const value = totals?.serviceLevel ?? null;
  const tone = toneFor(value, target);
  return <button type="button" className={`ns-kpi-card ${general ? "general" : ""} ${selected ? "selected" : ""}`} aria-pressed={selected} onClick={onClick}>
    <span className="ns-kpi-head"><strong>{title}</strong>{general && target !== null && <span className="ns-kpi-target">Meta {formatPercent(target)}</span>}</span>
    <span className="ns-kpi-body"><span className={`ns-kpi-value ${tone}`}>{formatRate(value)}</span><span className="ns-kpi-detail">{detail ?? (totals?.measured ? `${formatNumber(totals.onTime)} de ${formatNumber(totals.measured)} a tiempo` : "Sin órdenes medidas")}</span></span>
    <span className={`ns-kpi-state ${tone}`}>{tone === "success" ? <CheckCircle2 size={13} /> : tone === "neutral" ? <Clock size={13} /> : <TriangleAlert size={13} />}{toneLabels[tone]}</span>
  </button>;
}

// Incumplidas por razón: barras horizontales con el conteo y el peso sobre el total de incumplidas.
function ReasonList({ items }: { items: NsPlantsSummary["delayReasons"] }) {
  const total = items.reduce((sum, item) => sum + item.late, 0) || 1;
  if (!items.length) return <div className="billing-empty">No hay órdenes incumplidas para los filtros seleccionados.</div>;
  return <div className="billing-zone-list">{items.map((item) => {
    const name = item.name ?? noReasonLabel;
    const share = item.late / total;
    return <div className={`billing-zone-row ${item.name === null ? "ns-reason-missing" : ""}`} key={name}><div className="billing-zone-label"><span title={name}>{name}</span><strong>{formatNumber(item.late)}</strong></div><div className="billing-progress"><span style={{ width: `${Math.round(share * 100)}%` }} /></div><small>{formatPercent(share)} de las incumplidas</small></div>;
  })}</div>;
}

type ChartPoint = NsPlantsTotals & { key: string; label: string; title: string; hint: string; selected: boolean; onSelect: () => void };

function ValueLabel(props: { x?: number | string; y?: number | string; width?: number | string; value?: number | string | null }) {
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  // En pantallas angostas las barras de los días quedan muy delgadas: sin etiqueta, el valor queda en el tooltip.
  if (props.value === null || props.value === undefined || width < 16) return null;
  return <text x={x + width / 2} y={y - 6} textAnchor="middle" fill={chartColors.primary} fontSize={width < 22 ? 9 : 12} fontWeight={600}>{formatPercent(Number(props.value))}</text>;
}

export default function NsPlantasDashboard({ mode = "overview" }: { mode?: "overview" | "detail" }) {
  const isDetailView = mode === "detail";
  const initialFilters = useMemo(() => initialFiltersFor(isDetailView), [isDetailView]);
  // La vista principal muestra las incumplidas en páginas de 10.
  const pageSize = isDetailView ? detailPageSize : lateOrdersPageSize;
  const [rows, setRows] = useState<NsPlantsRow[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [plantOptions, setPlantOptions] = useState<string[]>([]);
  const [summary, setSummary] = useState<NsPlantsSummary | null>(null);
  // Resumen sin el filtro de planta: alimenta las tarjetas para que todas las plantas sigan visibles al elegir una.
  const [cardsSummary, setCardsSummary] = useState<NsPlantsSummary | null>(null);
  const [pagination, setPagination] = useState({ page: 1, pageSize, total: 0, totalPages: 1 });
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Los filtros consultan la API al cambiar, sin botón de aplicar (la búsqueda espera a que se deje de escribir).
  const [filters, setFilters] = useState<DashboardFilters>(initialFilters);
  const [selectedRow, setSelectedRow] = useState<NsPlantsRow | null>(null);

  const loadData = useCallback(async (targetPage = 1) => {
    setLoading(true);
    try {
      const withPlant = filters.plant !== all;
      const [payload, cardsPayload] = await Promise.all([
        fetchReport(filtersToParams(filters, targetPage, pageSize, isDetailView)),
        !isDetailView && withPlant ? fetchReport(filtersToParams({ ...filters, plant: all }, 1, 1, false)) : Promise.resolve(null),
      ]);
      const unfiltered = cardsPayload ?? payload;

      setRows(payload.rows);
      setAvailableYears(payload.years ?? []);
      setPlantOptions(unfiltered.filterOptions?.plants ?? []);
      setSummary(payload.summary);
      setCardsSummary(unfiltered.summary);
      setPagination(payload.pagination ?? { page: targetPage, pageSize, total: payload.rows.length, totalPages: 1 });
      setLoadedAt(payload.loadedAt ?? null);
      setError("");
    } catch (loadError) {
      setRows([]);
      setSummary(null);
      setCardsSummary(null);
      setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar la información.");
    } finally {
      setLoading(false);
    }
  }, [filters, isDetailView, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(1), 300);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    if (!selectedRow) return;
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedRow(null); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedRow]);

  const years = useMemo(() => {
    const list = availableYears.length ? availableYears : [Number(initialFilters.year)];
    return list.includes(Number(filters.year)) ? list : [Number(filters.year), ...list];
  }, [availableYears, initialFilters, filters.year]);
  const months = useMemo(() => Array.from({ length: 12 }, (_, index) => index + 1), []);
  const days = useMemo(() => Array.from({ length: daysInMonth(filters.year, filters.month) }, (_, index) => index + 1), [filters.year, filters.month]);
  const plants = useMemo(() => {
    const names = new Set([...plantOptions, ...(cardsSummary?.plants.map((plant) => plant.name) ?? [])]);
    if (filters.plant !== all) names.add(filters.plant);
    return Array.from(names).sort((a, b) => a.localeCompare(b, "es"));
  }, [plantOptions, cardsSummary, filters.plant]);

  // Cambiar año o mes limpia el día: el día solo tiene sentido dentro del mes elegido.
  const setFilter = (key: keyof DashboardFilters, value: string) => setFilters((current) => {
    const next = { ...current, [key]: value };
    if (key === "year" || key === "month") next.day = all;
    return next;
  });
  const togglePlant = (plant: string) => setFilters((current) => ({ ...current, plant: current.plant === plant ? all : plant }));
  const resetFilters = () => setFilters(initialFilters);
  const changePage = (targetPage: number) => {
    if (targetPage < 1 || targetPage > pagination.totalPages || targetPage === pagination.page) return;
    setPagination((current) => ({ ...current, page: targetPage }));
    void loadData(targetPage);
  };

  const target = summary?.target ?? cardsSummary?.target ?? null;
  const byMonth = filters.month === all;
  const monthlyYear = summary?.monthly[0]?.year ?? Number(filters.year);

  // Con año: un punto por mes (clic = filtrar el mes). Con mes: un punto por día (clic = filtrar o quitar el día).
  const chartData: ChartPoint[] = useMemo(() => {
    if (!summary) return [];
    if (byMonth) return summary.monthly.map((item) => ({
      ...item,
      key: `${item.year}-${item.month}`,
      label: monthLabel(item.month),
      title: `${formatMonthName(item.month)} ${item.year}`,
      hint: "Clic para ver los días del mes",
      selected: false,
      onSelect: () => setFilters((current) => ({ ...current, year: String(item.year), month: String(item.month), day: all })),
    }));
    return summary.daily.map((item) => {
      const day = dateValue(item.date).getDate();
      const measured = item.measured;
      return {
        measured,
        onTime: item.onTime,
        late: measured - item.onTime,
        serviceLevel: item.serviceLevel,
        key: item.date,
        label: String(day),
        title: fullDate(item.date),
        hint: filters.day === String(day) ? "Clic para quitar el filtro del día" : "Clic para filtrar este día",
        selected: filters.day === String(day),
        onSelect: () => setFilters((current) => ({ ...current, day: current.day === String(day) ? all : String(day) })),
      };
    });
  }, [summary, byMonth, filters.day]);

  const hasSelection = chartData.some((point) => point.selected);
  const yMin = useMemo(() => {
    const values = chartData.map((point) => point.serviceLevel).filter((value): value is number => value !== null);
    if (target !== null) values.push(target);
    if (!values.length) return 0;
    return Math.max(0, Math.floor((Math.min(...values) - 0.05) * 10) / 10);
  }, [chartData, target]);
  const percentTick = (value: unknown) => formatPercent(Number(value));
  const daily = useMemo(() => (summary?.daily ?? []).map((item) => ({ ...item, label: formatDate(item.date), title: fullDate(item.date) })), [summary]);
  const monthly = useMemo(() => (summary?.monthly ?? []).map((item) => ({ ...item, label: monthLabel(item.month), title: `${formatMonthName(item.month)} ${item.year}` })), [summary]);

  const periodLabel = filters.month === all ? `${filters.year}` : `${formatMonthName(Number(filters.month))}${filters.day !== all ? ` ${filters.day}` : ""} de ${filters.year}`;
  const chartTitle = byMonth ? `Nivel de servicio por mes · ${monthlyYear}` : `Nivel de servicio por día · ${formatMonthName(Number(filters.month))} ${filters.year}`;
  const generalTotals = cardsSummary;
  const generalDetail = generalTotals ? `${formatNumber(generalTotals.onTime)} de ${formatNumber(generalTotals.measured)} a tiempo · ${formatNumber(generalTotals.late)} incumplidas · ${formatNumber(generalTotals.inProgress + generalTotals.closedEarly)} aún en plazo` : undefined;
  const isDirty = !sameFilters(filters, initialFilters);

  const detailDrawer = selectedRow && <><button className="billing-drawer-backdrop" onClick={() => setSelectedRow(null)} aria-label="Cerrar detalle" /><aside className="billing-detail-drawer" aria-label={`Orden de fabricación ${selectedRow.docNum}`}>
    <div className="billing-drawer-header"><div><span className="billing-panel-kicker">ORDEN DE FABRICACIÓN</span><h2>{selectedRow.docNum}</h2></div><button onClick={() => setSelectedRow(null)} aria-label="Cerrar detalle"><X size={19} /></button></div>
    <div className="ns-drawer-status"><ComplianceChip value={selectedRow.compliance} /><span>{selectedRow.status}</span></div>
    <div className="billing-drawer-total"><span>Fecha ideal de entrega</span><strong>{fullDate(selectedRow.idealDate)}</strong><small>Amortiguador de {selectedRow.buffer ?? "—"} días hábiles desde la liberación</small></div>
    <dl className="billing-detail-list">
      <div><dt>Artículo</dt><dd>{selectedRow.item || "—"} ({selectedRow.itemCode})</dd></div>
      <div><dt>Cantidad planeada</dt><dd>{formatNumber(selectedRow.plannedQty)}</dd></div>
      <div><dt>Planta</dt><dd>{selectedRow.plant}{selectedRow.family && selectedRow.family !== selectedRow.plant ? ` · familia ${selectedRow.family}` : ""}</dd></div>
      <div><dt>Creación</dt><dd>{fullDate(selectedRow.createdAt)}</dd></div>
      <div><dt>Liberación</dt><dd>{fullDate(selectedRow.releaseDate)}</dd></div>
      <div><dt>Cierre</dt><dd>{fullDate(selectedRow.closeDate)}{selectedRow.adjustedCloseDate && selectedRow.adjustedCloseDate !== selectedRow.closeDate ? ` (cuenta como ${fullDate(selectedRow.adjustedCloseDate)}: cierre en sábado)` : ""}</dd></div>
      <div><dt>Razón de retraso</dt><dd>{selectedRow.delayReason ?? (selectedRow.compliance === "incumplio" ? noReasonLabel : "—")}</dd></div>
      <div><dt>Razón de retraso 2</dt><dd>{selectedRow.delayReason2 ?? "—"}</dd></div>
      <div><dt>Tipo de orden</dt><dd>{selectedRow.orderType ?? "—"}</dd></div>
      <div><dt>Tipo de pedido</dt><dd>{selectedRow.orderSource ?? "—"}</dd></div>
      <div><dt>Bodega</dt><dd>{selectedRow.warehouse}</dd></div>
    </dl>
  </aside></>;

  return <DashboardShell navigation={nsPlantsNavigation} activeHref={isDetailView ? "/ns-plantas/detalle" : "/ns-plantas"} title={isDetailView ? "Detalle de órdenes" : "Nivel de servicio de plantas"} className="ns-plants-shell" overlay={detailDrawer}>
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> MANUFACTURA</div><h1>{isDetailView ? "Detalle de órdenes de fabricación" : "Nivel de servicio de plantas"}</h1><p>{isDetailView ? "Consulta cada orden con su fecha ideal de entrega, su cierre y la razón de retraso." : "Órdenes de fabricación cerradas a tiempo frente a su fecha ideal de entrega. Solo cuentan las órdenes cuya fecha ideal ya pasó."}</p></div></div>

    <form className={`billing-filterbar ns-filterbar ${isDetailView ? "detail" : ""}`} onSubmit={(event) => event.preventDefault()}>
      <label><CalendarDays size={15} /><span>Año</span><select value={filters.year} onChange={(event) => setFilter("year", event.target.value)}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
      <label><span>Mes</span><select value={filters.month} onChange={(event) => setFilter("month", event.target.value)}><option value={all}>Todos los meses</option>{months.map((month) => <option key={month} value={String(month)}>{formatMonthName(month)}</option>)}</select></label>
      <label><span>Día</span><select value={filters.day} onChange={(event) => setFilter("day", event.target.value)}><option value={all}>Todos los días</option>{days.map((day) => <option key={day} value={String(day)}>{day}</option>)}</select></label>
      <label><Factory size={15} /><span>Planta</span><select value={filters.plant} onChange={(event) => setFilter("plant", event.target.value)}><option value={all}>Todas las plantas</option>{plants.map((plant) => <option key={plant} value={plant}>{plant}</option>)}</select></label>
      {isDetailView && <label><span>Cumplimiento</span><select value={filters.compliance} onChange={(event) => setFilter("compliance", event.target.value)}><option value={all}>Todas las órdenes</option>{(Object.keys(complianceLabels) as NsPlantsCompliance[]).map((value) => <option key={value} value={value}>{complianceLabels[value]}</option>)}</select></label>}
      {isDetailView && <label className="ns-filter-search"><Search size={15} /><input type="search" value={filters.search} onChange={(event) => setFilter("search", event.target.value)} placeholder="Buscar orden o artículo..." aria-label="Buscar orden o artículo" enterKeyHint="search" /></label>}
      <button className="billing-reset-button" type="button" onClick={resetFilters} disabled={!isDirty}>Limpiar</button>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(1)}>Reintentar</button></div>}

    {!isDetailView && <>
    <div className="ns-kpi-strip" aria-label="Nivel de servicio general y por planta" aria-busy={loading}>
      {loading && !cardsSummary ? Array.from({ length: 5 }, (_, index) => <div key={index} className={`ns-kpi-card skeleton ${index === 0 ? "general" : ""}`}><span className="billing-skeleton" /></div>) : <>
        <ServiceCard general title={`NS general · ${periodLabel}`} totals={generalTotals} target={target} selected={filters.plant === all} onClick={() => setFilter("plant", all)} detail={generalDetail} />
        {plants.map((name) => <ServiceCard key={name} title={name} totals={cardsSummary?.plants.find((plant) => plant.name === name) ?? null} target={target} selected={filters.plant === name} onClick={() => togglePlant(name)} />)}
      </>}
    </div>

    <section className="billing-panel ns-main-chart">
      <div className="billing-panel-heading"><div><span className="billing-panel-kicker">{filters.plant === all ? "TODAS LAS PLANTAS" : `PLANTA ${filters.plant.toUpperCase()}`}</span><h2>{chartTitle}</h2><p className="ns-panel-note">{byMonth ? "Haz clic en un mes para ver sus días." : "Haz clic en un día para filtrarlo; otro clic lo quita."}</p></div>
        {!byMonth && <button type="button" className="billing-secondary-button small" onClick={() => setFilters((current) => ({ ...current, month: all, day: all }))}><ArrowLeft size={15} /> Ver todo {filters.year}</button>}
      </div>
      <div className="billing-chart-legend"><span><i className="ns-legend-bar success" /> Cumple</span><span><i className="ns-legend-bar warning" /> Cerca (hasta 5 puntos abajo)</span><span><i className="ns-legend-bar danger" /> Bajo la meta</span><span><i className="ns-legend-target" /> Meta {target === null ? "" : formatPercent(target)}</span></div>
      {loading && !chartData.length ? <div className="billing-chart-skeleton"><span /><span /><span /></div> : chartData.length ? <div className="billing-chart ns-bar-chart" role="img" aria-label={chartTitle}><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 24, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} interval={byMonth ? 0 : "preserveStartEnd"} minTickGap={4} tick={{ fill: chartColors.axis, fontSize: 12 }} />
        <YAxis axisLine={false} tickLine={false} tick={{ fill: chartColors.axis, fontSize: 12 }} tickFormatter={percentTick} domain={[yMin, 1]} allowDataOverflow width={56} />
        <Tooltip cursor={{ fill: chartColors.grid, opacity: .5 }} content={<ChartTooltip rows={(data) => [["Nivel de servicio", formatRate(data.serviceLevel as number | null)], ["Cumplidas", formatNumber(Number(data.onTime))], ["Incumplidas", formatNumber(Number(data.late))], ["Medidas", formatNumber(Number(data.measured))]]} />} />
        {target !== null && <ReferenceLine y={target} stroke={toneColors.success} strokeDasharray="5 5" strokeWidth={2} ifOverflow="extendDomain" />}
        <Bar dataKey="serviceLevel" name="Nivel de servicio" radius={[4, 4, 0, 0]} maxBarSize={byMonth ? 96 : 40} isAnimationActive={false} cursor="pointer" onClick={(data) => (data as unknown as { payload?: ChartPoint }).payload?.onSelect()}>
          {chartData.map((point) => <Cell key={point.key} fill={toneColors[toneFor(point.serviceLevel, target)]} fillOpacity={hasSelection && !point.selected ? .35 : 1} />)}
          <LabelList dataKey="serviceLevel" content={ValueLabel} />
        </Bar>
      </BarChart></ResponsiveContainer></div> : <div className="billing-empty">No hay órdenes con fecha ideal vencida para los filtros seleccionados.</div>}
    </section>

    <section className="billing-panel ns-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">INCUMPLIDAS · {periodLabel.toUpperCase()}{filters.plant === all ? "" : ` · ${filters.plant.toUpperCase()}`}</span><h2>Órdenes que no cumplieron</h2><p>{formatNumber(pagination.total)} órdenes cerradas después de su fecha ideal o vencidas sin cerrar · clic en una para ver su detalle</p></div></div>
      <div className="billing-table-scroll"><table className="billing-data-table"><thead><tr><th>Fecha ideal</th><th>Orden</th><th>Artículo</th><th>Planta</th><th>Liberación</th><th>Cierre</th><th className="align-right">Atraso</th><th>Razón de retraso</th><th aria-label="Abrir detalle" /></tr></thead><tbody>
        {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={9}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : rows.length ? rows.map((row) => {
          const days = delayDays(row);
          return <tr key={row.id} tabIndex={0} onClick={() => setSelectedRow(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedRow(row); } }}>
            <td><span className="billing-date-cell">{row.idealDate ? formatDate(row.idealDate) : "—"}</span><small>{row.idealDate ? dateValue(row.idealDate).getFullYear() : ""}</small></td>
            <td><strong className="billing-docnum">{row.docNum}</strong><small>{row.itemCode}</small></td>
            <td><span className="billing-group-cell">{row.item || "—"}</span><small>{formatNumber(row.plannedQty)} unidades</small></td>
            <td><span className="billing-group-cell">{row.plant}</span><small>{row.family ?? ""}</small></td>
            <td>{formatDate(row.releaseDate)}</td>
            <td>{row.adjustedCloseDate ? formatDate(row.adjustedCloseDate) : <span className="ns-status danger"><Clock size={13} />Sin cerrar</span>}</td>
            <td className="align-right number-cell">{days === null ? "—" : `${formatNumber(days)} ${days === 1 ? "día" : "días"}`}</td>
            <td><span className="billing-group-cell">{row.delayReason ?? noReasonLabel}</span></td>
            <td><ChevronRight size={16} className="billing-row-chevron" /></td>
          </tr>;
        }) : <tr><td colSpan={9} className="billing-table-state"><CheckCircle2 size={22} /><strong>Ninguna orden incumplida</strong><span>Todas las órdenes medidas del periodo cumplieron su fecha ideal.</span></td></tr>}
      </tbody></table></div>
      <TablePager shown={rows.length} total={pagination.total} page={pagination.page} totalPages={pagination.totalPages} loading={loading} noun="órdenes" onPageChange={changePage} />
    </section>

    <div className="ns-two-column-grid">
      <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">EVOLUCIÓN DIARIA</span><h2>Nivel de servicio por fecha ideal</h2><p className="ns-panel-note">Días del periodo elegido; no responde al filtro de día.</p></div></div>
        <div className="billing-chart-legend"><span><i className="ns-legend-solid" /> Nivel de servicio</span><span><i className="ns-legend-target" /> Meta {target === null ? "" : formatPercent(target)}</span></div>
        {loading && !summary ? <div className="billing-chart-skeleton"><span /><span /><span /></div> : daily.length ? <div className="billing-chart" role="img" aria-label="Nivel de servicio por día de la fecha ideal de entrega"><ResponsiveContainer width="100%" height="100%"><LineChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={16} tick={{ fill: chartColors.axis, fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: chartColors.axis, fontSize: 12 }} tickFormatter={percentTick} domain={[0, 1]} width={56} />
          <Tooltip cursor={{ stroke: chartColors.grid }} content={<ChartTooltip rows={(data) => [["Nivel de servicio", formatRate(data.serviceLevel as number | null)], ["Cumplidas", formatNumber(Number(data.onTime))], ["Medidas", formatNumber(Number(data.measured))]]} />} />
          {target !== null && <ReferenceLine y={target} stroke={toneColors.success} strokeDasharray="5 5" strokeWidth={2} />}
          <Line type="linear" dataKey="serviceLevel" name="Nivel de servicio" stroke={chartColors.primary} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, fill: chartColors.surface }} isAnimationActive={false} connectNulls={false} />
        </LineChart></ResponsiveContainer></div> : <div className="billing-empty">No hay órdenes con fecha ideal vencida para los filtros seleccionados.</div>}
      </section>
      <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">EVOLUCIÓN MENSUAL</span><h2>Nivel de servicio por mes de {monthlyYear}</h2><p className="ns-panel-note">Siempre el año completo: solo responde al año y a la planta.</p></div></div>
        <div className="billing-chart-legend"><span><i className="ns-legend-bar" /> Nivel de servicio</span><span><i className="ns-legend-target" /> Meta {target === null ? "" : formatPercent(target)}</span></div>
        {loading && !summary ? <div className="billing-chart-skeleton"><span /><span /><span /></div> : monthly.length ? <div className="billing-chart" role="img" aria-label={`Nivel de servicio por mes de ${monthlyYear}`}><ResponsiveContainer width="100%" height="100%"><BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={4} tick={{ fill: chartColors.axis, fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: chartColors.axis, fontSize: 12 }} tickFormatter={percentTick} domain={[0, 1]} width={56} />
          <Tooltip cursor={{ fill: chartColors.grid }} content={<ChartTooltip rows={(data) => [["Nivel de servicio", formatRate(data.serviceLevel as number | null)], ["Cumplidas", formatNumber(Number(data.onTime))], ["Incumplidas", formatNumber(Number(data.late))], ["Medidas", formatNumber(Number(data.measured))]]} />} />
          {target !== null && <ReferenceLine y={target} stroke={toneColors.success} strokeDasharray="5 5" strokeWidth={2} />}
          <Bar dataKey="serviceLevel" name="Nivel de servicio" fill={chartColors.primary} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />
        </BarChart></ResponsiveContainer></div> : <div className="billing-empty">No hay órdenes medidas en {monthlyYear} para los filtros seleccionados.</div>}
      </section>
    </div>

    <div className="ns-two-column-grid">
      <section className="billing-panel ns-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">PLANTAS</span><h2>Nivel de servicio por planta</h2><p>Meta de {target === null ? "—" : formatPercent(target)} para cada planta.</p></div></div>
        <div className="billing-table-scroll"><table className="billing-data-table ns-plant-table"><thead><tr><th>Planta</th><th className="align-right">Medidas</th><th className="align-right">Incumplidas</th><th className="align-right">Nivel</th><th>Frente a la meta</th></tr></thead><tbody>
          {loading && !summary ? Array.from({ length: 4 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={5}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : summary?.plants.length ? summary.plants.map((plant) => <tr key={plant.name} tabIndex={0} className={filters.plant === plant.name ? "selected" : ""} onClick={() => togglePlant(plant.name)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePlant(plant.name); } }}>
            <td><strong>{plant.name}</strong></td>
            <td className="align-right">{formatNumber(plant.measured)}</td>
            <td className="align-right">{formatNumber(plant.late)}</td>
            <td className="align-right number-cell">{formatRate(plant.serviceLevel)}</td>
            <td>{target !== null && <TargetStatus value={plant.serviceLevel} target={target} />}</td>
          </tr>) : <tr><td colSpan={5} className="billing-table-state"><strong>Sin órdenes medidas para los filtros seleccionados</strong></td></tr>}
        </tbody></table></div>
      </section>
      <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">CAUSAS</span><h2>Incumplidas por razón de retraso</h2><p className="ns-panel-note">La razón se registra en SAP; &quot;{noReasonLabel}&quot; son las incumplidas que no la tienen.</p></div></div>
        {loading && !summary ? <div className="billing-zone-skeleton"><span /><span /><span /></div> : <ReasonList items={summary?.delayReasons ?? []} />}
      </section>
    </div>
    </>}

    {isDetailView && <section className="billing-panel ns-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">DETALLE</span><h2>Órdenes de fabricación</h2><p>{formatNumber(pagination.total)} órdenes encontradas · página {pagination.page} de {pagination.totalPages}</p></div><div className="billing-table-actions"><button className="billing-secondary-button small" onClick={() => void loadData(pagination.page)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></div></div>
      <div className="billing-table-scroll"><table className="billing-data-table"><thead><tr><th>Fecha ideal</th><th>Orden</th><th>Artículo</th><th>Planta</th><th>Liberación</th><th>Cierre</th><th>Cumplimiento</th><th>Razón de retraso</th><th aria-label="Abrir detalle" /></tr></thead><tbody>
        {loading ? Array.from({ length: 6 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={9}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : rows.length ? rows.map((row) => <tr key={row.id} tabIndex={0} onClick={() => setSelectedRow(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedRow(row); } }}>
          <td><span className="billing-date-cell">{row.idealDate ? formatDate(row.idealDate) : "—"}</span><small>{row.idealDate ? dateValue(row.idealDate).getFullYear() : ""}</small></td>
          <td><strong className="billing-docnum">{row.docNum}</strong><small>{row.itemCode}</small></td>
          <td><span className="billing-group-cell">{row.item || "—"}</span><small>{formatNumber(row.plannedQty)} unidades</small></td>
          <td><span className="billing-group-cell">{row.plant}</span><small>{row.family ?? ""}</small></td>
          <td>{formatDate(row.releaseDate)}</td>
          <td>{row.adjustedCloseDate ? formatDate(row.adjustedCloseDate) : <span className="ns-muted">Abierta</span>}</td>
          <td><ComplianceChip value={row.compliance} /></td>
          <td><span className="billing-group-cell">{row.delayReason ?? (row.compliance === "incumplio" ? noReasonLabel : "—")}</span></td>
          <td><ChevronRight size={16} className="billing-row-chevron" /></td>
        </tr>) : <tr><td colSpan={9} className="billing-table-state"><Search size={22} /><strong>No encontramos órdenes</strong><span>Prueba cambiando los filtros o el texto de búsqueda.</span></td></tr>}
      </tbody></table></div>
      <TablePager shown={rows.length} total={pagination.total} page={pagination.page} totalPages={pagination.totalPages} loading={loading} noun="órdenes" onPageChange={changePage} />
    </section>}

    <footer className="billing-footer"><span>{loadedAt ? `Datos de SAP cargados ${formatDateTime(loadedAt)} · se actualizan a las 6:00 y a las 17:00` : "Se actualiza a las 6:00 y a las 17:00"}</span><span>Firplak · Portal interno</span></footer>
  </DashboardShell>;
}
