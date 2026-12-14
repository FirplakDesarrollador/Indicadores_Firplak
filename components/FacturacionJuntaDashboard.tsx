"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { Database, Filter, Receipt, RefreshCw, ShoppingCart, Store, Target, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import ShareList from "@/components/dashboard/ShareList";
import ExportMenu, { type ExportItem } from "@/components/informe-junta/ExportMenu";
import { chartColors, chartOtherColor, chartSeriesColors, chartTooltipStyle } from "@/lib/brand";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatCompactCurrency, formatDateTime, formatNumber, formatMonthName, formatPercent } from "@/lib/dashboard/format";
import { juntaNavigation } from "@/lib/dashboard/navigation";
import type { FilterOption } from "@/lib/dashboard/options";
import { readStoredFilters, storeFilters } from "@/lib/informe-junta/storage";
import type { JuntaBillingPayload, JuntaComparison, JuntaSubgroup } from "@/lib/informe-junta/types";

type SubgroupFilter = "todos" | JuntaSubgroup;
type ListKey = "mes" | "asesor" | "sala" | "categoria";
type Filters = Record<ListKey, string[]> & { subgrupo: SubgroupFilter; anio: string; anioComparar: string };

// Sin año, la API toma el año en curso contra el anterior, cortados en el mismo día.
const emptyFilters: Filters = { subgrupo: "todos", anio: "", anioComparar: "", mes: [], asesor: [], sala: [], categoria: [] };
const storageKey = "informe-junta:facturacion:filtros";

const subgroupTabs: Array<{ value: SubgroupFilter; label: string }> = [
  { value: "todos", label: "Canal propio" },
  { value: "Firplak Home", label: "Salas" },
  { value: "E-commerce", label: "E-commerce" },
];

const monthOptions: FilterOption[] = Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: formatMonthName(index + 1) }));
const shortMonth = (month: number) => formatMonthName(month).slice(0, 3);
const roomOrder = ["Medellín", "Cali", "Bogotá", "Sin sala"];

function sameFilters(a: Filters, b: Filters) {
  return (Object.keys(a) as Array<keyof Filters>).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

function toParams(filters: Filters) {
  const params = new URLSearchParams();
  if (filters.anio) params.set("anio", filters.anio);
  if (filters.anioComparar) params.set("anioComparar", filters.anioComparar);
  if (filters.subgrupo !== "todos") params.set("subgrupo", filters.subgrupo);
  for (const key of ["mes", "asesor", "sala", "categoria"] as ListKey[]) for (const value of filters[key]) params.append(key, value);
  return params;
}

async function fetchBilling(params: URLSearchParams) {
  const response = await fetch(`/api/informe-junta/facturacion?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<JuntaBillingPayload & { error?: string }>(response, "La consulta de facturación");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar la facturación.");
  return payload;
}

const axisTick = { fill: chartColors.axis, fontSize: 12 };
const money = (value: unknown) => (typeof value === "number" ? formatCompactCurrency(value) : "");
const moneyLabel = (value: unknown) => (typeof value === "number" && value !== 0 ? formatCompactCurrency(value) : "");
const percentLabel = (value: unknown) => (typeof value === "number" ? formatPercent(value) : "");
const signedPercent = (value: number | null) => (value === null ? "sin base" : `${value > 0 ? "+" : ""}${formatPercent(value)}`);
const colorAt = (index: number) => chartSeriesColors[index % chartSeriesColors.length];

// Variación de F1: verde si crece y rojo si cae (aprobado por la solicitante el 2026-12-14).
const variationColor = (value: unknown) => (typeof value === "number" && value < 0 ? chartColors.danger : chartColors.success);
type PointProps = { cx?: number; cy?: number; payload?: { variation?: number | null } };
function VariationDot({ cx, cy, payload }: PointProps) {
  if (cx === undefined || cy === undefined || payload?.variation == null) return <g />;
  return <circle cx={cx} cy={cy} r={4} fill={variationColor(payload.variation)} stroke={chartColors.surface} strokeWidth={1.5} />;
}
type LabelProps = { x?: number | string; y?: number | string; value?: unknown };
function VariationLabel({ x, y, value }: LabelProps) {
  if (typeof value !== "number" || x === undefined || y === undefined) return null;
  return <text x={Number(x)} y={Number(y) - 8} textAnchor="middle" fontSize={10} fontWeight={600} fill={variationColor(value)}>{signedPercent(value)}</text>;
}

function comparisonDetail(item: JuntaComparison, compareYear: number) {
  const parts = [`${signedPercent(item.variation)} vs. ${compareYear}`];
  if (item.compliance !== null) parts.push(`${formatPercent(item.compliance)} del presupuesto`);
  return parts.join(" · ");
}

function Panel({ kicker, title, description, children }: { kicker: string; title: string; description: string; children: ReactNode }) {
  return <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">{kicker}</span><h2>{title}</h2><p>{description}</p></div></div>{children}</section>;
}

function ChartFrame({ label, minWidth, tall, children }: { label: string; minWidth: number; tall?: boolean; children: ReactElement }) {
  return <div className="junta-chart-scroll"><div className={`junta-chart ${tall ? "junta-chart-tall" : ""}`} style={{ minWidth }} role="img" aria-label={label}><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></div>;
}

const Empty = ({ text }: { text: string }) => <div className="junta-chart-empty">{text}</div>;

type ChartRow = Record<string, string | number>;

// F6 a F8: una línea por serie, mes a mes. Con pocas series se rotula cada punto.
function TrendChart({ label, rows, series, minWidth, units }: { label: string; rows: ChartRow[]; series: string[]; minWidth: number; units?: boolean }) {
  const labelled = series.length <= 3;
  const tick = units ? (value: unknown) => (typeof value === "number" ? formatNumber(value) : "") : money;
  const pointLabel = units ? (value: unknown) => (typeof value === "number" && value !== 0 ? formatNumber(value) : "") : moneyLabel;
  return <ChartFrame label={label} minWidth={minWidth} tall={series.length > 3}>
    <LineChart data={rows} margin={{ top: 24, right: 32, left: 0, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke={chartColors.grid} />
      <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
      <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={tick} width={units ? 56 : 84} />
      <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => (units ? `${formatNumber(value)} unidades` : formatCompactCurrency(value))} />
      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
      {series.map((name, index) => <Line key={name} dataKey={name} stroke={colorAt(index)} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false}>{labelled && <LabelList dataKey={name} position="top" formatter={pointLabel} fontSize={10} fill={colorAt(index)} />}</Line>)}
    </LineChart>
  </ChartFrame>;
}

// Selector local de F5 y F6 (revisión del 2026-12-14): canal completo, solo salas o solo e-commerce.
function ScopeTabs({ label, value, onChange }: { label: string; value: SubgroupFilter; onChange: (value: SubgroupFilter) => void }) {
  return <div className="billing-tabs junta-room-tabs" role="tablist" aria-label={label}>{subgroupTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={value === tab.value} className={value === tab.value ? "active" : ""} onClick={() => onChange(tab.value)}>{tab.label}</button>)}</div>;
}

export default function FacturacionJuntaDashboard() {
  const [data, setData] = useState<JuntaBillingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draftFilters, setDraftFilters] = useState<Filters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(emptyFilters);
  const [room, setRoom] = useState("Medellín");
  const [categoryScope, setCategoryScope] = useState<SubgroupFilter>("todos");
  const [zoomScope, setZoomScope] = useState<SubgroupFilter>("todos");
  const [restored, setRestored] = useState(false);

  // Respuestas fuera de orden: solo cuenta la última consulta.
  const requestId = useRef(0);
  const loadData = useCallback(async (filters: Filters) => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const payload = await fetchBilling(toParams(filters));
      if (id !== requestId.current) return;
      setData(payload);
      setError("");
    } catch (loadError) {
      if (id !== requestId.current) return;
      setData(null);
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar la información.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Primera carga con los filtros guardados en la sesión, si los hay.
  useEffect(() => {
    const stored = readStoredFilters(storageKey, emptyFilters);
    const initial = stored ? { ...stored, subgrupo: subgroupTabs.some((tab) => tab.value === stored.subgrupo) ? stored.subgrupo : "todos" } : emptyFilters;
    setDraftFilters(initial);
    setAppliedFilters(initial);
    setRestored(true);
    void loadData(initial);
  }, [loadData]);

  useEffect(() => { if (restored) storeFilters(storageKey, appliedFilters); }, [restored, appliedFilters]);

  // Los filtros se aplican solos al cambiar (pedido del desarrollador, 2026-12-11), con una espera corta
  // para no consultar por cada casilla mientras se marcan varias.
  useEffect(() => {
    if (sameFilters(draftFilters, appliedFilters)) return;
    const timer = setTimeout(() => {
      setAppliedFilters(draftFilters);
      void loadData(draftFilters);
    }, 400);
    return () => clearTimeout(timer);
  }, [draftFilters, appliedFilters, loadData]);

  const isFiltered = !sameFilters(appliedFilters, emptyFilters) || !sameFilters(draftFilters, emptyFilters);
  const options = data?.filterOptions;
  const yearOptions = options?.years ?? [];

  const advisorOptions = useMemo(() => Array.from(new Set((options?.advisors ?? [])
    .filter((item) => draftFilters.subgrupo === "todos" || item.subgroup === draftFilters.subgrupo)
    .map((item) => item.advisor))).map((advisor) => ({ value: advisor, label: advisor })), [options, draftFilters.subgrupo]);
  const roomOptions = useMemo(() => (options?.rooms ?? []).map((value) => ({ value, label: value })), [options]);
  const categoryOptions = useMemo(() => (options?.categories ?? []).map((value) => ({ value, label: value })), [options]);
  const defaultCategoriesLabel = options?.defaultCategories.join(", ") ?? "Indoor, Outdoor, Cocina, Bañeras, Ropas, Baño";

  // Enter dentro de un filtro no recarga la página: la consulta ya va sola.
  const applyFilters = (event: FormEvent) => event.preventDefault();
  const resetFilters = () => {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    void loadData(emptyFilters);
  };
  const updateList = (key: ListKey) => (values: string[]) => setDraftFilters((current) => ({ ...current, [key]: values }));
  const changeSubgroup = (subgrupo: SubgroupFilter) => setDraftFilters((current) => ({ ...current, subgrupo, asesor: [] }));

  const year = data?.year;
  const compareYear = data?.compareYear ?? 0;
  const monthRows = useMemo(() => (data?.byMonth ?? []).map((row) => ({ ...row, mes: shortMonth(row.month) })), [data]);

  // F5 y F6: una serie por categoría y mes, del subgrupo elegido en cada gráfica.
  const categoryNames = useMemo(() => Array.from(new Set((data?.categories ?? []).map((row) => row.category))), [data]);
  const categoryRowsFor = useCallback((scope: SubgroupFilter, names: string[], measure: "sales" | "units" = "sales"): ChartRow[] => (data?.months ?? []).map((month) => ({
    mes: shortMonth(month),
    ...Object.fromEntries(names.map((category) => [category, (data?.categories ?? [])
      .filter((row) => row.month === month && row.category === category && (scope === "todos" || row.subgroup === scope))
      .reduce((sum, row) => sum + row[measure], 0)])),
  })), [data]);
  const categoryRows = useMemo(() => categoryRowsFor(categoryScope, categoryNames), [categoryRowsFor, categoryScope, categoryNames]);
  const zoomCategories = categoryNames.filter((category) => category === "Indoor" || category === "Outdoor");
  const zoomRows = useMemo(() => categoryRowsFor(zoomScope, zoomCategories), [categoryRowsFor, zoomScope, zoomCategories]);
  const zoomUnitRows = useMemo(() => categoryRowsFor(zoomScope, zoomCategories, "units"), [categoryRowsFor, zoomScope, zoomCategories]);

  // F7: la sala elegida, con todas sus categorías ordenadas de mayor a menor venta.
  const roomNames = useMemo(() => roomOrder.filter((name) => (data?.rooms ?? []).some((row) => row.room === name)), [data]);
  const activeRoom = roomNames.includes(room) ? room : roomNames[0];
  const roomCategories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of data?.rooms ?? []) if (row.room === activeRoom) totals.set(row.category, (totals.get(row.category) ?? 0) + row.sales);
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).map(([category]) => category);
  }, [data, activeRoom]);
  const roomCategoryRows = useMemo((): ChartRow[] => (data?.months ?? []).map((month) => ({
    mes: shortMonth(month),
    ...Object.fromEntries(roomCategories.map((category) => [category, (data?.rooms ?? []).filter((row) => row.room === activeRoom && row.month === month && row.category === category).reduce((sum, row) => sum + row.sales, 0)])),
  })), [data, activeRoom, roomCategories]);

  // F8: total de cada sala por mes, con todas las categorías.
  const roomTotals = useMemo(() => (data?.months ?? []).map((month) => ({
    month,
    mes: shortMonth(month),
    ...Object.fromEntries(roomNames.map((name) => [name, (data?.rooms ?? []).filter((row) => row.room === name && row.month === month).reduce((sum, row) => sum + row.sales, 0)])),
  })) as ChartRow[], [data, roomNames]);
  const roomTotal = (name: string) => roomTotals.reduce((sum, row) => sum + (Number(row[name]) || 0), 0);
  const monthTotal = (row: ChartRow) => roomNames.reduce((sum, name) => sum + (Number(row[name]) || 0), 0);

  const advisorGroups = (["E-commerce", "Firplak Home"] as JuntaSubgroup[])
    .filter((subgroup) => (data?.advisors ?? []).some((row) => row.subgroup === subgroup))
    .map((subgroup) => ({ subgroup, items: (data?.advisors ?? []).filter((row) => row.subgroup === subgroup).map((row) => ({ name: row.advisor, value: row.sales })) }));

  const showRooms = appliedFilters.subgrupo !== "E-commerce";
  // Exportar: una hoja por gráfica con las cifras que se ven, y los filtros activos.
  const exportFilters: Array<[string, string]> = [
    ["Subgrupo", subgroupTabs.find((tab) => tab.value === appliedFilters.subgrupo)?.label ?? "Canal propio"],
    ["Periodo", data ? `${data.period.from} a ${data.period.to}` : ""],
    ["Comparado con", data ? `${data.period.compareFrom} a ${data.period.compareTo}` : ""],
    ["Meses", appliedFilters.mes.length ? appliedFilters.mes.map((month) => formatMonthName(Number(month))).join(", ") : "Todos"],
    ["Asesores", appliedFilters.asesor.join(", ") || "Todos"],
    ["Salas", appliedFilters.sala.join(", ") || "Todas"],
    ["Categorías", appliedFilters.categoria.join(", ") || defaultCategoriesLabel],
  ];
  const yearLabel = String(year ?? "");
  const compareLabel = String(compareYear);
  const subgroupLabel = (subgroup: JuntaSubgroup) => (subgroup === "Firplak Home" ? "Salas" : "E-commerce");
  const exportItems: ExportItem[] = data ? [
    { id: "resumen", label: "Resumen", build: () => ({
      columns: [{ header: "Subgrupo" }, { header: `Venta ${yearLabel}`, format: "money" }, { header: `Venta ${compareLabel}`, format: "money" }, { header: "Variación", format: "percent" }, { header: "Presupuesto", format: "money" }, { header: "Cumplimiento", format: "percent" }, { header: "Clientes facturados", format: "integer" }, { header: "Ticket promedio", format: "money" }],
      rows: [...data.summary.bySubgroup.map((item) => ({ ...item, name: subgroupLabel(item.subgroup) })), { ...data.summary, name: "Total" }]
        .map((item) => [item.name, item.sales, item.previousSales, item.variation, item.budget, item.compliance, item.customers, item.ticket]),
    }) },
    { id: "f1", label: "F1 Venta vs año anterior", build: () => ({
      columns: [{ header: "Mes" }, { header: `Venta ${compareLabel}`, format: "money" }, { header: `Venta ${yearLabel}`, format: "money" }, { header: "Variación", format: "percent" }],
      rows: data.byMonth.map((row) => [formatMonthName(row.month), row.previousSales, row.sales, row.variation]),
    }) },
    { id: "f2", label: "F2 Venta vs presupuesto", build: () => ({
      columns: [{ header: "Mes" }, { header: "Venta", format: "money" }, { header: "Presupuesto", format: "money" }, { header: "Cumplimiento", format: "percent" }],
      rows: data.byMonth.map((row) => [formatMonthName(row.month), row.sales, row.budget, row.compliance]),
    }) },
    { id: "ticket", label: "Ticket promedio por mes", build: () => ({
      columns: [{ header: "Mes" }, { header: `Clientes ${compareLabel}`, format: "integer" }, { header: `Ticket ${compareLabel}`, format: "money" }, { header: `Clientes ${yearLabel}`, format: "integer" }, { header: `Ticket ${yearLabel}`, format: "money" }],
      rows: data.byMonth.map((row) => [formatMonthName(row.month), row.previousCustomers, row.previousTicket, row.customers, row.ticket]),
    }) },
    { id: "f4", label: "F4 Ranking de asesores", build: () => ({
      columns: [{ header: "Subgrupo" }, { header: "Asesor" }, { header: "Venta", format: "money" }, { header: "Participación", format: "percent" }],
      rows: data.advisors.map((row) => [subgroupLabel(row.subgroup), row.advisor, row.sales, row.share]),
    }) },
    { id: "f5", label: "F5 Categorías por mes", build: () => ({
      columns: [{ header: "Mes" }, { header: "Subgrupo" }, { header: "Categoría" }, { header: `Venta ${yearLabel}`, format: "money" }, { header: `Venta ${compareLabel}`, format: "money" }],
      rows: data.categories.map((row) => [formatMonthName(row.month), subgroupLabel(row.subgroup), row.category, row.sales, row.previousSales]),
    }) },
    { id: "f6", label: "F6 Indoor y outdoor", build: () => ({
      columns: [{ header: "Mes" }, { header: "Subgrupo" }, { header: "Categoría" }, { header: `Venta ${yearLabel}`, format: "money" }, { header: `Venta ${compareLabel}`, format: "money" }, { header: `Unidades ${yearLabel}`, format: "integer" }, { header: `Unidades ${compareLabel}`, format: "integer" }],
      rows: data.categories.filter((row) => row.category === "Indoor" || row.category === "Outdoor").map((row) => [formatMonthName(row.month), subgroupLabel(row.subgroup), row.category, row.sales, row.previousSales, row.units, row.previousUnits]),
    }) },
    ...(showRooms ? [
      { id: "f7", label: "F7 Salas por categoría", build: (): ReturnType<ExportItem["build"]> => ({
        columns: [{ header: "Sala" }, { header: "Mes" }, { header: "Categoría" }, { header: "Venta", format: "money" }],
        rows: data.rooms.map((row) => [row.room, formatMonthName(row.month), row.category, row.sales]),
      }) },
      { id: "f8", label: "F8 Salas por mes", build: (): ReturnType<ExportItem["build"]> => ({
        columns: [{ header: "Sala" }, ...roomTotals.map((row) => ({ header: formatMonthName(Number(row.month)), format: "money" as const })), { header: "Total", format: "money" }],
        rows: [...roomNames.map((name) => [name, ...roomTotals.map((row) => Number(row[name]) || 0), roomTotal(name)]), ["Total", ...roomTotals.map((row) => monthTotal(row)), roomNames.reduce((sum, name) => sum + roomTotal(name), 0)]],
      }) },
    ] : []),
  ] : [];

  const width = (columns: number, perColumn = 64) => Math.max(640, columns * perColumn);

  return <DashboardShell navigation={juntaNavigation} activeHref="/informe-junta" title="Facturación" className="junta-shell">
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> CANAL PROPIO B2C</div><h1>Facturación del canal propio</h1><p>Venta neta facturada (facturas menos notas crédito) de las salas Firplak Home y el e-commerce{data ? `, del 1 de enero al ${new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${data.period.to}T00:00:00Z`))} de ${year} frente al mismo corte de ${compareYear}` : ""}.</p></div></div>

    <form className="billing-filterbar" onSubmit={applyFilters}>
      <div className="billing-filterbar-primary">
        <div className="billing-tabs junta-medio" role="tablist" aria-label="Subgrupo">{subgroupTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={draftFilters.subgrupo === tab.value} className={draftFilters.subgrupo === tab.value ? "active" : ""} onClick={() => changeSubgroup(tab.value)}>{tab.label}</button>)}</div>
        <div className="billing-filter-actions"><ExportMenu fileName={`informe-junta-facturacion-${year ?? ""}.xlsx`} filters={exportFilters} items={exportItems} disabled={!data} /><button className="billing-reset-button" type="button" onClick={resetFilters} disabled={!isFiltered}>Limpiar</button></div>
      </div>
      <div className="billing-advanced-filters junta-advanced-filters">
        <div className="billing-advanced-filters-heading"><div><Filter size={15} /><span>Más filtros</span></div></div>
        <label className="junta-select"><span>Año</span><select value={draftFilters.anio} onChange={(event) => setDraftFilters((current) => ({ ...current, anio: event.target.value, anioComparar: "" }))}><option value="">Año en curso</option>{yearOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label className="junta-select"><span>Comparar con</span><select value={draftFilters.anioComparar} onChange={(event) => setDraftFilters((current) => ({ ...current, anioComparar: event.target.value }))}><option value="">Año anterior</option>{yearOptions.filter((item) => item < (Number(draftFilters.anio) || (yearOptions[0] ?? 0) + 1)).map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <MultiSelectFilter label="Mes" values={draftFilters.mes} options={monthOptions} emptyLabel="Todos los meses" onChange={updateList("mes")} />
        <MultiSelectFilter label="Asesor" values={draftFilters.asesor} options={advisorOptions} emptyLabel="Todos los asesores" onChange={updateList("asesor")} disabled={loading && !options} />
        <MultiSelectFilter label="Sala" values={draftFilters.sala} options={roomOptions} emptyLabel="Todas las salas" onChange={updateList("sala")} disabled={loading && !options} />
        <MultiSelectFilter label="Categorías de las gráficas" values={draftFilters.categoria} options={categoryOptions} emptyLabel={defaultCategoriesLabel} onChange={updateList("categoria")} disabled={loading && !options} />
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(appliedFilters)}>Reintentar</button></div>}

    <div className="junta-metric-row">{loading && !data ? Array.from({ length: 5 }, (_, index) => <MetricSkeleton key={index} />) : data && <>
      <MetricCard label={`Venta ${year}`} value={formatCompactCurrency(data.summary.sales)} detail={comparisonDetail(data.summary, compareYear)} icon={TrendingUp} />
      <MetricCard label={`Venta ${compareYear} al mismo corte`} value={formatCompactCurrency(data.summary.previousSales)} detail={`Del 1 de enero al ${data.period.compareTo.slice(8)}/${data.period.compareTo.slice(5, 7)}`} icon={Target} />
      <MetricCard label="Ticket promedio" value={data.summary.ticket === null ? "—" : formatCompactCurrency(data.summary.ticket)} detail={`${formatNumber(data.summary.customers)} clientes facturados · ${data.summary.previousTicket === null ? `sin base en ${compareYear}` : `${formatCompactCurrency(data.summary.previousTicket)} en ${compareYear}`}`} icon={Receipt} />
      {data.summary.bySubgroup.map((item) => <MetricCard key={item.subgroup} label={item.subgroup === "Firplak Home" ? "Salas (Firplak Home)" : "E-commerce"} value={formatCompactCurrency(item.sales)} detail={comparisonDetail(item, compareYear)} icon={item.subgroup === "Firplak Home" ? Store : ShoppingCart} />)}
    </>}</div>

    <Panel kicker="F1 · CRECIMIENTO" title={`Venta ${year} vs. ${compareYear} por mes`} description="Barras con la venta neta de cada año y línea con la variación del mes: verde si crece, rojo si cae.">
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !monthRows.length ? <Empty text="No hay meses para los filtros seleccionados." /> : <ChartFrame label="Venta por mes frente al año anterior" minWidth={width(monthRows.length, 72)}>
        <ComposedChart data={monthRows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
          <YAxis yAxisId="money" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={84} />
          <YAxis yAxisId="pct" orientation="right" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={percentLabel} width={56} />
          <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number, name: string) => (name === "Variación" ? signedPercent(value) : formatCompactCurrency(value))} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <ReferenceLine yAxisId="pct" y={0} stroke={chartColors.grid} />
          <Bar yAxisId="money" dataKey="previousSales" name={String(compareYear)} fill={chartOtherColor} isAnimationActive={false} />
          <Bar yAxisId="money" dataKey="sales" name={String(year)} fill={chartColors.primary} isAnimationActive={false}><LabelList dataKey="sales" position="top" formatter={moneyLabel} fontSize={10} fill={chartColors.axis} /></Bar>
          <Line yAxisId="pct" dataKey="variation" name="Variación" stroke={chartColors.axis} strokeWidth={1.5} strokeDasharray="4 3" dot={({ key, ...point }: PointProps & { key?: string }) => <VariationDot key={key} {...point} />} activeDot={false} isAnimationActive={false}><LabelList dataKey="variation" content={(props: LabelProps) => <VariationLabel {...props} />} /></Line>
        </ComposedChart>
      </ChartFrame>}
    </Panel>

    <Panel kicker="F2 · PRESUPUESTO" title={`Venta vs. presupuesto ${year ?? ""}`} description="Columnas con la venta y el presupuesto de cada mes y línea con el cumplimiento.">
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !data?.budgetLoaded ? <Empty text="El presupuesto aún no está cargado en SQL Server (tabla Presupuesto_canal_propio)." /> : <ChartFrame label="Venta frente a presupuesto por mes" minWidth={width(monthRows.length, 72)}>
        <ComposedChart data={monthRows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
          <YAxis yAxisId="money" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={84} />
          <YAxis yAxisId="pct" orientation="right" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={percentLabel} width={56} />
          <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number, name: string) => (name === "Cumplimiento" ? formatPercent(value) : formatCompactCurrency(value))} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <ReferenceLine yAxisId="pct" y={1} stroke={chartColors.danger} strokeDasharray="4 4" />
          <Bar yAxisId="money" dataKey="sales" name="Venta" fill={chartColors.primary} isAnimationActive={false} />
          <Bar yAxisId="money" dataKey="budget" name="Presupuesto" fill={chartOtherColor} isAnimationActive={false} />
          <Line yAxisId="pct" dataKey="compliance" name="Cumplimiento" stroke={chartColors.delivery} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false}><LabelList dataKey="compliance" position="top" formatter={percentLabel} fontSize={10} fill={chartColors.delivery} /></Line>
        </ComposedChart>
      </ChartFrame>}
    </Panel>

    <Panel kicker="TICKET PROMEDIO" title={`Ticket promedio por mes, ${year ?? ""} vs. ${compareYear}`} description="Venta neta del mes dividida entre los clientes distintos facturados ese mes. Un cliente que solo tiene notas crédito no cuenta.">
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !monthRows.length ? <Empty text="No hay meses para los filtros seleccionados." /> : <ChartFrame label="Ticket promedio por mes frente al año anterior" minWidth={width(monthRows.length, 72)}>
        <BarChart data={monthRows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={84} />
          <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar dataKey="previousTicket" name={String(compareYear)} fill={chartOtherColor} isAnimationActive={false} />
          <Bar dataKey="ticket" name={String(year)} fill={chartColors.primary} isAnimationActive={false}><LabelList dataKey="ticket" position="top" formatter={moneyLabel} fontSize={10} fill={chartColors.axis} /></Bar>
        </BarChart>
      </ChartFrame>}
    </Panel>

    <div className="junta-two-column">{advisorGroups.length ? advisorGroups.map((group) => <Panel key={group.subgroup} kicker="F4 · ASESORES" title={`Ranking de ${group.subgroup === "Firplak Home" ? "salas" : "e-commerce"} ${year}`} description="Venta neta de cada asesor y su participación en el periodo.">
      <div className="junta-scroll-list"><ShareList items={group.items} emptyText="Sin ventas en el periodo." shareLabel="de la venta" /></div>
    </Panel>) : !loading && <Panel kicker="F4 · ASESORES" title="Ranking de asesores" description="Venta neta de cada asesor en el periodo."><Empty text="No hay ventas para los filtros seleccionados." /></Panel>}</div>

    <Panel kicker="F5 · CATEGORÍAS" title={`Venta por categoría y mes ${year ?? ""}`} description="Una columna por categoría en cada mes. Las categorías se eligen en el filtro y quedan fijas hasta que se cambien.">
      <ScopeTabs label="Subgrupo de F5" value={categoryScope} onChange={setCategoryScope} />
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !categoryNames.length ? <Empty text="No hay ventas de las categorías elegidas." /> : <ChartFrame label="Venta por categoría y mes" minWidth={width(categoryRows.length * categoryNames.length, 26)} tall>
        <BarChart data={categoryRows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="14%">
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={84} />
          <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          {categoryNames.map((category, index) => <Bar key={category} dataKey={category} fill={colorAt(index)} isAnimationActive={false}><LabelList dataKey={category} position="top" formatter={moneyLabel} fontSize={9} fill={chartColors.axis} angle={-90} offset={18} /></Bar>)}
        </BarChart>
      </ChartFrame>}
    </Panel>

    <Panel kicker="F6 · HIDROMASAJES" title="Indoor y outdoor por mes" description="Tendencia de las dos categorías de hidromasajes en pesos y en unidades vendidas, del canal completo, solo salas o solo e-commerce.">
      <ScopeTabs label="Subgrupo de F6" value={zoomScope} onChange={setZoomScope} />
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !zoomCategories.length ? <Empty text="Incluye Indoor y Outdoor en el filtro de categorías para ver esta gráfica." /> : <div className="junta-two-column junta-f6">
        <div><h3 className="junta-subtitle">En pesos</h3><TrendChart label="Venta de indoor y outdoor por mes en pesos" rows={zoomRows} series={zoomCategories} minWidth={width(zoomRows.length, 48)} /></div>
        <div><h3 className="junta-subtitle">En unidades</h3><TrendChart label="Unidades de indoor y outdoor por mes" rows={zoomUnitRows} series={zoomCategories} minWidth={width(zoomUnitRows.length, 48)} units /></div>
      </div>}
    </Panel>

    {showRooms && <Panel kicker="F7 · SALAS" title={`Venta por sala y categoría ${year ?? ""}`} description="Todas las categorías de la sala elegida, mes a mes, de mayor a menor venta.">
      {roomNames.length > 0 && <div className="billing-tabs junta-room-tabs" role="tablist" aria-label="Sala">{roomNames.map((name) => <button key={name} type="button" role="tab" aria-selected={activeRoom === name} className={activeRoom === name ? "active" : ""} onClick={() => setRoom(name)}>{name}</button>)}</div>}
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !roomNames.length ? <Empty text="No hay ventas de salas para los filtros seleccionados." /> : <TrendChart label={`Venta por categoría en la sala ${activeRoom}`} rows={roomCategoryRows} series={roomCategories} minWidth={width(roomCategoryRows.length, 64)} />}
    </Panel>}

    {showRooms && <Panel kicker="F8 · SALAS" title={`Venta total por sala y mes ${year ?? ""}`} description="Todas las categorías. La tabla repite las cifras con el total de cada sala y de cada mes.">
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !roomNames.length ? <Empty text="No hay ventas de salas para los filtros seleccionados." /> : <>
        <TrendChart label="Venta total por sala y mes" rows={roomTotals} series={roomNames} minWidth={width(roomTotals.length, 64)} />
        <div className="billing-table-scroll junta-room-table"><table className="billing-data-table"><thead><tr><th>Sala</th>{roomTotals.map((row) => <th key={String(row.month)} className="align-right">{String(row.mes)}</th>)}<th className="align-right">Total</th></tr></thead><tbody>
          {roomNames.map((name) => <tr key={name}><td>{name}</td>{roomTotals.map((row) => <td key={String(row.month)} className="align-right number-cell">{formatCompactCurrency(Number(row[name]) || 0)}</td>)}<td className="align-right number-cell"><strong>{formatCompactCurrency(roomTotal(name))}</strong></td></tr>)}
        </tbody><tfoot><tr><th scope="row">Total</th>{roomTotals.map((row) => <td key={String(row.month)} className="align-right number-cell"><strong>{formatCompactCurrency(monthTotal(row))}</strong></td>)}<td className="align-right number-cell"><strong>{formatCompactCurrency(roomNames.reduce((sum, name) => sum + roomTotal(name), 0))}</strong></td></tr></tfoot></table></div>
      </>}
    </Panel>}

    <footer className="billing-footer">
      <span>{data ? `Informe_ventas consultado ${formatDateTime(data.updatedAt)} · Canal B2C, subgrupos Firplak Home y e-commerce` : "Facturación de Informe_ventas"}</span>
      <span><button className="billing-secondary-button small" type="button" onClick={() => void loadData(appliedFilters)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></span>
    </footer>
  </DashboardShell>;
}
