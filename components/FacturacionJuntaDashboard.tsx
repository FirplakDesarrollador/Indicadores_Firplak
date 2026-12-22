"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { Database, Filter, Receipt, RefreshCw, ShoppingCart, Store, Target, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Customized, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import ShareList from "@/components/dashboard/ShareList";
import ExportMenu, { type ExportItem } from "@/components/informe-junta/ExportMenu";
import { addTrends, averageCaption, AverageCards, averageOf, formatAverageCount, axisTick, ChartLabels, chartMargin, chartText, compactMoney, headroomDomain, SignStrip, trendLine, yAxisWidth } from "@/components/informe-junta/charts";
import { chartCategoricalColors, chartColors, chartRoomColors, chartSeriesColors, chartSeriesDashes, chartTooltipStyle } from "@/lib/brand";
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
// Picos por asesor: hasta 6 líneas, una por color de chartCategoricalColors.
const maxPeakAdvisors = 6;
const allAdvisorsLabel = "Todos los asesores";
const solidLines = [""];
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

// Tablas de F7 y F8 en millones, sin «$» ni «M» (la tabla lo dice arriba) para que quepan sin desplazarse.
const millionsNumber = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const millions = (value: number) => (value === 0 ? "—" : millionsNumber.format(value / 1_000_000));
const money = (value: unknown) => (typeof value === "number" ? formatCompactCurrency(value) : "");
const moneyLabel = (value: unknown) => (typeof value === "number" && value !== 0 ? formatCompactCurrency(value) : "");
const signedPercent = (value: number | null) => (value === null ? "sin base" : `${value > 0 ? "+" : ""}${formatPercent(value)}`);
// Rótulos de valor de las gráficas de pesos: horizontales, con decimal y sin él solo si no caben (2026-12-22).
const moneyLabels = <Customized component={<ChartLabels labelFormat={formatCompactCurrency} compactFormat={compactMoney} />} />;
// Año de comparación en sage (serie 2 del manual) y año principal en navy (serie 1).
const compareFill = chartColors.secondary;
const currentFill = chartColors.primary;
const barRadius: [number, number, number, number] = [4, 4, 0, 0];
// F7: además de cada sala, el canal completo y el e-commerce (revisión del 2026-12-16).
const allRooms = "Todas";
const ecommerceRoom = "E-commerce";

function comparisonDetail(item: JuntaComparison, compareYear: number) {
  const parts = [`${signedPercent(item.variation)} vs. ${compareYear}`];
  if (item.compliance !== null) parts.push(`${formatPercent(item.compliance)} del presupuesto al corte`);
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

// F6 a F8: una línea por serie, mes a mes, con el valor de cada punto acomodado para que no se monte (2026-12-22).
function TrendChart({ label, rows, series, minWidth, units, colors = chartSeriesColors, dashes = chartSeriesDashes, trend = true }: { label: string; rows: ChartRow[]; series: string[]; minWidth: number; units?: boolean; colors?: string[]; dashes?: string[]; trend?: boolean }) {
  const trendRows = addTrends(rows, series);
  const tick = units ? (value: unknown) => (typeof value === "number" ? formatNumber(value) : "") : money;
  return <ChartFrame label={label} minWidth={minWidth} tall={series.length > 3}>
    <LineChart data={trendRows} margin={{ top: 24, right: 32, left: 0, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke={chartColors.grid} />
      <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} padding={{ left: 28, right: 28 }} />
      <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={tick} width={units ? 56 : yAxisWidth} />
      <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => (units ? `${formatNumber(value)} unidades` : formatCompactCurrency(value))} />
      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
      {series.map((name, index) => <Line key={name} dataKey={name} stroke={colors[index % colors.length]} strokeDasharray={dashes[index % dashes.length]} strokeWidth={2} dot={{ r: 3, strokeDasharray: "" }} isAnimationActive={false} />)}
      {trend && series.map((name, index) => trendLine(name, name, colors[index % colors.length]))}
      {units ? <Customized component={<ChartLabels labelFormat={(value: number) => formatNumber(value)} />} /> : moneyLabels}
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
  const [room, setRoom] = useState(allRooms);
  const [shownCategories, setShownCategories] = useState<string[]>([]);
  const [categoryScope, setCategoryScope] = useState<SubgroupFilter>("todos");
  const [zoomScope, setZoomScope] = useState<SubgroupFilter>("todos");
  // Picos por asesor (después de F4): canal y asesores elegidos aquí; sin asesores, los 3 que más venden.
  const [peakScope, setPeakScope] = useState<SubgroupFilter>("todos");
  const [peakAdvisors, setPeakAdvisors] = useState<string[]>([]);
  const [peakSeries, setPeakSeries] = useState<{ key: string; byMonth: Map<number, number> } | null>(null);
  const [peakLoading, setPeakLoading] = useState(false);
  const [peakError, setPeakError] = useState("");
  const peakRequest = useRef(0);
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
  const monthRows = useMemo(() => (data?.byMonth ?? []).map((row) => ({ ...row, mes: shortMonth(row.month), complianceGap: row.compliance === null ? null : row.compliance - 1 })), [data]);
  // F1, F2 y ticket: línea de tendencia solo del año en curso (pedido del desarrollador, 2026-12-22).
  // F2: promedio simple del cumplimiento de cada mes con presupuesto, del año y de cada semestre (pedido de la solicitante, 2026-12-22).
  const monthlyCompliance = useMemo(() => {
    const to = data ? data.period.to : "";
    const lastDay = to ? new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0)).getUTCDate() : 0;
    const openMonth = data && Number(to.slice(5, 7)) === data.period.lastMonth && Number(to.slice(8)) !== lastDay ? data.period.lastMonth : null;
    const summarize = (from: number, until: number) => {
      const values = (data?.byMonth ?? []).filter((row) => row.month >= from && row.month <= until && row.compliance !== null);
      return {
        count: values.length,
        average: values.length ? values.reduce((sum, row) => sum + (row.compliance ?? 0), 0) / values.length : null,
        includesCurrent: values.some((row) => row.month === openMonth),
      };
    };
    return { year: summarize(1, 12), first: summarize(1, 6), second: summarize(7, 12) };
  }, [data]);
  const trendMonthRows = useMemo(() => addTrends(monthRows, ["sales", "ticket"]), [monthRows]);

  // F5 y F6: una serie por categoría y mes, del subgrupo elegido en cada gráfica.
  const categoryNames = useMemo(() => Array.from(new Set((data?.categories ?? []).map((row) => row.category))), [data]);
  const categoryRowsFor = useCallback((scope: SubgroupFilter, names: string[], measure: "sales" | "units" = "sales"): ChartRow[] => (data?.months ?? []).map((month) => ({
    mes: shortMonth(month),
    ...Object.fromEntries(names.map((category) => [category, (data?.categories ?? [])
      .filter((row) => row.month === month && row.category === category && (scope === "todos" || row.subgroup === scope))
      .reduce((sum, row) => sum + row[measure], 0)])),
  })), [data]);
  // F5: una gráfica pequeña por categoría con los dos años (en lugar de una serie de color por categoría).
  const categoryPanels = useMemo(() => categoryNames.map((category) => {
    const rows = (data?.months ?? []).map((month) => {
      const items = (data?.categories ?? []).filter((row) => row.month === month && row.category === category && (categoryScope === "todos" || row.subgroup === categoryScope));
      return { mes: shortMonth(month), sales: items.reduce((sum, row) => sum + row.sales, 0), previousSales: items.reduce((sum, row) => sum + row.previousSales, 0) };
    });
    const sales = rows.reduce((sum, row) => sum + row.sales, 0);
    const previousSales = rows.reduce((sum, row) => sum + row.previousSales, 0);
    return { category, rows, sales, variation: previousSales ? (sales - previousSales) / Math.abs(previousSales) : null };
  }).sort((a, b) => b.sales - a.sales).filter((panel) => !shownCategories.length || shownCategories.includes(panel.category)), [data, categoryNames, categoryScope, shownCategories]);
  const panelOptions = useMemo(() => categoryNames.map((value) => ({ value, label: value })), [categoryNames]);
  const zoomCategories = categoryNames.filter((category) => category === "Indoor" || category === "Outdoor");
  const zoomRows = useMemo(() => categoryRowsFor(zoomScope, zoomCategories), [categoryRowsFor, zoomScope, zoomCategories]);
  const zoomUnitRows = useMemo(() => categoryRowsFor(zoomScope, zoomCategories, "units"), [categoryRowsFor, zoomScope, zoomCategories]);

  // F8: solo salas físicas. F7: «Todas», cada sala y el e-commerce (si la API ya lo envía).
  const roomNames = useMemo(() => roomOrder.filter((name) => (data?.rooms ?? []).some((row) => row.room === name)), [data]);
  const f7Tabs = useMemo(() => {
    const names = [...roomNames, ...((data?.rooms ?? []).some((row) => row.room === ecommerceRoom) ? [ecommerceRoom] : [])];
    return names.length > 1 ? [allRooms, ...names] : names;
  }, [data, roomNames]);
  const activeRoom = f7Tabs.includes(room) ? room : f7Tabs[0];
  // Tabla de F7: todas las categorías de la vista elegida por mes, de mayor a menor venta, con totales.
  const roomCategoryTable = useMemo(() => {
    const months = data?.months ?? [];
    const byCategory = new Map<string, number[]>();
    for (const row of data?.rooms ?? []) {
      if (activeRoom !== allRooms && row.room !== activeRoom) continue;
      const values = byCategory.get(row.category) ?? months.map(() => 0);
      const index = months.indexOf(row.month);
      if (index >= 0) values[index] += row.sales;
      byCategory.set(row.category, values);
    }
    return Array.from(byCategory, ([category, values]) => ({ category, values, total: values.reduce((sum, value) => sum + value, 0) }))
      .sort((a, b) => b.total - a.total);
  }, [data, activeRoom]);
  const roomMonthTotals = useMemo(() => (data?.months ?? []).map((_, index) => roomCategoryTable.reduce((sum, item) => sum + item.values[index], 0)), [data, roomCategoryTable]);
  const roomGrandTotal = roomMonthTotals.reduce((sum, value) => sum + value, 0);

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

  // Picos por asesor: el canal de la hoja manda; si la hoja está en «Canal propio», se elige aquí.
  const peakSubgroup: SubgroupFilter = appliedFilters.subgrupo !== "todos" ? appliedFilters.subgrupo : peakScope;
  const peakOptions = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of data?.advisors ?? []) if (peakSubgroup === "todos" || row.subgroup === peakSubgroup) totals.set(row.advisor, (totals.get(row.advisor) ?? 0) + row.sales);
    return Array.from(totals, ([value, sales]) => ({ value, sales })).sort((a, b) => b.sales - a.sales).map(({ value }) => ({ value, label: value }));
  }, [data, peakSubgroup]);
  // Cada asesor elegido ocupa un puesto de color y lo conserva al prender o apagar otros (el color sigue al asesor).
  // peakAdvisors guarda los puestos ("" = libre). Sin elegir, una sola línea con todos los asesores del canal;
  // al prender un asesor se ve asesor por asesor (pedido de la solicitante, 2026-12-22).
  const peakSlots = useMemo(() => {
    const valid = peakAdvisors.map((name) => (peakOptions.some((option) => option.value === name) ? name : ""));
    return Array.from({ length: maxPeakAdvisors }, (_, index) => valid[index] ?? "");
  }, [peakAdvisors, peakOptions]);
  const peakSelected = useMemo(() => peakSlots.filter(Boolean), [peakSlots]);
  const peakAll = peakSelected.length === 0;
  const peakChosen = useMemo(() => (peakAll ? [allAdvisorsLabel] : peakSelected), [peakAll, peakSelected]);
  const peakColors = useMemo(() => (peakAll ? [chartCategoricalColors[0]] : peakSlots.flatMap((name, index) => (name ? [chartCategoricalColors[index]] : []))), [peakAll, peakSlots]);
  const togglePeakAdvisor = (name: string) => {
    const slots = [...peakSlots];
    const at = slots.indexOf(name);
    if (at >= 0) {
      slots[at] = "";
    } else {
      const free = slots.indexOf("");
      if (free < 0) return;
      slots[free] = name;
    }
    setPeakAdvisors(slots);
  };
  // Una consulta por asesor con los mismos filtros de la hoja (la API ya filtra por asesor): no hace falta otro endpoint.
  const peakKey = data && peakOptions.length ? JSON.stringify([toParams(appliedFilters).toString(), peakSubgroup, peakChosen]) : "";
  useEffect(() => {
    if (!peakKey) return;
    const id = ++peakRequest.current;
    const names = peakChosen;
    setPeakLoading(true);
    // «Todos los asesores» conserva el filtro de asesor de la hoja, si lo hay.
    Promise.all(names.map((name) => fetchBilling(toParams(name === allAdvisorsLabel && peakSelected.length === 0 ? { ...appliedFilters, subgrupo: peakSubgroup } : { ...appliedFilters, subgrupo: peakSubgroup, asesor: [name] }))
      .then((payload) => payload.byMonth.map((row) => [row.month, row.sales] as const))))
      .then((results) => {
        if (id !== peakRequest.current) return;
        const byMonth = new Map<number, number>();
        results.forEach((rows, index) => rows.forEach(([month, sales]) => byMonth.set(month * 100 + index, sales)));
        setPeakSeries({ key: peakKey, byMonth });
        setPeakError("");
      })
      .catch((peakFailure) => { if (id === peakRequest.current) setPeakError(peakFailure instanceof Error ? peakFailure.message : "No fue posible cargar la venta por asesor."); })
      .finally(() => { if (id === peakRequest.current) setPeakLoading(false); });
    // peakKey ya resume filtros, canal y asesores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peakKey]);
  const peakRows = useMemo(() => (data?.months ?? []).map((month) => ({
    mes: shortMonth(month),
    ...Object.fromEntries(peakChosen.map((name, index) => [name, peakSeries?.byMonth.get(month * 100 + index) ?? 0])),
  })) as ChartRow[], [data, peakChosen, peakSeries]);
  const peakReady = peakSeries?.key === peakKey;
  const roomLabel = (name: string) => (name === allRooms ? "Todas" : name);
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
    { id: "f7", label: "F7 Salas por categoría", build: () => ({
      columns: [{ header: "Sala" }, { header: "Mes" }, { header: "Categoría" }, { header: "Venta", format: "money" }],
      rows: data.rooms.map((row) => [row.room, formatMonthName(row.month), row.category, row.sales]),
    }) },
    { id: "picos", label: "Picos por asesor", build: () => ({
      columns: [{ header: "Asesor" }, ...peakRows.map((row) => ({ header: String(row.mes), format: "money" as const })), { header: "Total", format: "money" }],
      rows: peakChosen.map((name) => [name, ...peakRows.map((row) => Number(row[name]) || 0), peakRows.reduce((sum, row) => sum + (Number(row[name]) || 0), 0)]),
    }) },
    ...(showRooms ? [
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

    <Panel kicker="F1 · CRECIMIENTO" title={`Venta ${year} vs. ${compareYear} por mes`} description={`Venta neta de cada mes. Debajo, la variación frente a ${compareYear}: verde si crece, rojo si cae.`}>
      {monthRows.length > 0 && <AverageCards caption={averageCaption(monthRows.length)} items={[{ label: String(year), value: averageOf(monthRows, "sales"), format: formatCompactCurrency, color: currentFill }, { label: String(compareYear), value: averageOf(monthRows, "previousSales"), format: formatCompactCurrency, color: compareFill }]} />}
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !monthRows.length ? <Empty text="No hay meses para los filtros seleccionados." /> : <>
        <ChartFrame label="Venta por mes frente al año anterior" minWidth={width(monthRows.length, 72)}>
          <ComposedChart data={trendMonthRows} margin={chartMargin} barCategoryGap="24%" barGap={2}>
            <CartesianGrid vertical={false} stroke={chartColors.grid} />
            <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={yAxisWidth} domain={headroomDomain} />
            <Tooltip cursor={{ fill: "rgb(50 67 84 / .04)" }} contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            <Bar dataKey="previousSales" name={String(compareYear)} fill={compareFill} radius={barRadius} isAnimationActive={false} />
            <Bar dataKey="sales" name={String(year)} fill={currentFill} radius={barRadius} isAnimationActive={false} />
            {trendLine("sales", String(year), currentFill)}
            {moneyLabels}
          </ComposedChart>
        </ChartFrame>
        <SignStrip rows={monthRows} xKey="mes" valueKey="variation" label={`Variación vs. ${compareYear}`} baselineLabel={`vs. ${compareYear}`} minWidth={width(monthRows.length, 72)} format={(value) => signedPercent(value)} />
      </>}
    </Panel>

    <Panel kicker="F2 · PRESUPUESTO" title={`Venta vs. presupuesto ${year ?? ""}`} description={`Venta y presupuesto de cada mes, con su valor encima de cada barra. Debajo, el cumplimiento: verde si llega al 100 %, rojo si no. El presupuesto de cada mes va completo, también el del mes en curso.`}>
      {data?.budgetLoaded && monthlyCompliance.year.count > 0 && <div className="junta-ticket-cards junta-compliance-cards">
        <MetricCard label="Cumplimiento promedio mensual" value={formatPercent(monthlyCompliance.year.average ?? 0)} detail={complianceDetail(monthlyCompliance.year)} icon={Target} />
        <MetricCard label={`Promedio semestre 1 ${year ?? ""}`} value={monthlyCompliance.first.average === null ? "—" : formatPercent(monthlyCompliance.first.average)} detail={complianceDetail(monthlyCompliance.first, "enero a junio")} icon={TrendingUp} />
        <MetricCard label={`Promedio semestre 2 ${year ?? ""}`} value={monthlyCompliance.second.average === null ? "—" : formatPercent(monthlyCompliance.second.average)} detail={complianceDetail(monthlyCompliance.second, "julio a diciembre")} icon={TrendingUp} />
      </div>}
      {data?.budgetLoaded && monthRows.length > 0 && <AverageCards caption={averageCaption(monthRows.length)} items={[{ label: "Venta", value: averageOf(monthRows, "sales"), format: formatCompactCurrency, color: currentFill }, { label: "Presupuesto", value: averageOf(monthRows, "budget"), format: formatCompactCurrency, color: compareFill }]} />}
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !data?.budgetLoaded ? <Empty text="El presupuesto aún no está cargado en SQL Server (tabla Presupuesto_canal_propio)." /> : <>
        <ChartFrame label="Venta frente a presupuesto por mes" minWidth={width(monthRows.length, 72)}>
          <ComposedChart data={trendMonthRows} margin={chartMargin} barCategoryGap="24%" barGap={2}>
            <CartesianGrid vertical={false} stroke={chartColors.grid} />
            <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={yAxisWidth} domain={headroomDomain} />
            <Tooltip cursor={{ fill: "rgb(50 67 84 / .04)" }} contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
            <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            <Bar dataKey="sales" name="Venta" fill={currentFill} radius={barRadius} isAnimationActive={false} />
            <Bar dataKey="budget" name="Presupuesto" fill={compareFill} radius={barRadius} isAnimationActive={false} />
            {trendLine("sales", "venta", currentFill)}
            {moneyLabels}
          </ComposedChart>
        </ChartFrame>
        <SignStrip rows={monthRows} xKey="mes" valueKey="complianceGap" labelKey="compliance" label="Cumplimiento del presupuesto" baselineLabel="Meta 100 %" minWidth={width(monthRows.length, 72)} format={(value) => formatPercent(value)} />
      </>}
    </Panel>

    <Panel kicker="TICKET PROMEDIO" title={`Ticket promedio por mes, ${year ?? ""} vs. ${compareYear}`} description="Venta neta del mes dividida entre los clientes distintos facturados ese mes. Un cliente que solo tiene notas crédito no cuenta.">
      {data && data.summary.bySubgroup.length > 0 && <div className="junta-ticket-cards">{data.summary.bySubgroup.map((item) => <MetricCard key={item.subgroup} label={`Ticket ${item.subgroup === "Firplak Home" ? "salas" : "e-commerce"} ${year}`} value={item.ticket === null ? "—" : formatCompactCurrency(item.ticket)} detail={item.previousTicket === null ? `Sin base en ${compareYear}` : `${formatCompactCurrency(item.previousTicket)} en ${compareYear} al mismo corte · ${signedPercent(item.ticket === null ? null : (item.ticket - item.previousTicket) / Math.abs(item.previousTicket))}`} icon={item.subgroup === "Firplak Home" ? Store : ShoppingCart} />)}</div>}
      {monthRows.length > 0 && <AverageCards caption={averageCaption(monthRows.length)} items={[{ label: String(year), value: averageOf(monthRows, "ticket"), format: formatCompactCurrency, color: currentFill }, { label: String(compareYear), value: averageOf(monthRows, "previousTicket"), format: formatCompactCurrency, color: compareFill }]} />}
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !monthRows.length ? <Empty text="No hay meses para los filtros seleccionados." /> : <ChartFrame label="Ticket promedio por mes frente al año anterior" minWidth={width(monthRows.length, 72)}>
        <ComposedChart data={trendMonthRows} margin={chartMargin} barCategoryGap="24%" barGap={2}>
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
          <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} width={yAxisWidth} domain={headroomDomain} />
          <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar dataKey="previousTicket" name={String(compareYear)} fill={compareFill} radius={barRadius} isAnimationActive={false} />
          <Bar dataKey="ticket" name={String(year)} fill={currentFill} radius={barRadius} isAnimationActive={false} />
          {trendLine("ticket", String(year), currentFill)}
          {moneyLabels}
        </ComposedChart>
      </ChartFrame>}
    </Panel>

    <div className="junta-two-column">{advisorGroups.length ? advisorGroups.map((group) => <Panel key={group.subgroup} kicker="F4 · ASESORES" title={`Ranking de ${group.subgroup === "Firplak Home" ? "salas" : "e-commerce"} ${year}`} description="Venta neta de cada asesor y su participación en el periodo.">
      {data && group.items.length > 0 && <AverageCards caption="Promedios del periodo" items={[{ label: `Por mes · ${data.months.length} ${data.months.length === 1 ? "mes" : "meses"}`, value: group.items.reduce((sum, item) => sum + item.value, 0) / Math.max(1, data.months.length), format: formatCompactCurrency }, { label: `Por asesor · ${group.items.length}`, value: group.items.reduce((sum, item) => sum + item.value, 0) / group.items.length, format: formatCompactCurrency }]} />}
      <div className="junta-scroll-list"><ShareList items={group.items} emptyText="Sin ventas en el periodo." shareLabel="de la venta" /></div>
    </Panel>) : !loading && <Panel kicker="F4 · ASESORES" title="Ranking de asesores" description="Venta neta de cada asesor en el periodo."><Empty text="No hay ventas para los filtros seleccionados." /></Panel>}</div>

    <Panel kicker="F4 · PICOS POR ASESOR" title={`Venta por asesor y mes ${year ?? ""}`} description="Venta neta de cada asesor mes a mes, para ver si viene subiendo o bajando. Elige el canal y prende o apaga cada asesor con su botón (hasta 6 a la vez). Sin asesores prendidos se ve la venta de todos los asesores del canal en una sola línea.">
      <div className="junta-tab-row">
        {appliedFilters.subgrupo === "todos" && <ScopeTabs label="Canal de los picos por asesor" value={peakScope} onChange={(value) => { setPeakScope(value); setPeakAdvisors([]); }} />}
      </div>
      {peakOptions.length > 0 && <div className="junta-chip-list" role="group" aria-label="Asesores de la gráfica"><button type="button" className={`junta-chip ${peakAll ? "active" : ""}`} aria-pressed={peakAll} onClick={() => setPeakAdvisors([])}>{peakAll && <i style={{ background: chartCategoricalColors[0] }} />}{allAdvisorsLabel}</button>{peakOptions.map((option) => {
        const slot = peakSlots.indexOf(option.value);
        const active = slot >= 0;
        const full = !active && !peakSlots.includes("");
        return <button key={option.value} type="button" className={`junta-chip ${active ? "active" : ""}`} aria-pressed={active} disabled={full} title={full ? "Ya hay 6 asesores en la gráfica: apaga uno para prender otro." : undefined} onClick={() => togglePeakAdvisor(option.value)}>{active && <i style={{ background: chartCategoricalColors[slot] }} />}{option.label}</button>;
      })}</div>}
      {peakReady && peakRows.length > 0 && <AverageCards caption={averageCaption(peakRows.length)} items={peakChosen.map((name, index) => ({ label: name, value: averageOf(peakRows, name), format: formatCompactCurrency, color: peakColors[index] }))} />}
      {peakError && <div className="billing-alert"><Database size={16} /><span>{peakError}</span></div>}
      {(loading && !data) || (peakLoading && !peakReady) ? <div className="junta-chart-skeleton billing-skeleton" /> : !peakOptions.length ? <Empty text="No hay asesores con venta para los filtros seleccionados." /> : <TrendChart label="Venta por asesor y mes" rows={peakRows} series={peakChosen} minWidth={width(peakRows.length, 72)} colors={peakColors} dashes={solidLines} trend={false} />}
    </Panel>

    <Panel kicker="F5 · CATEGORÍAS" title={`Venta por categoría y mes, ${year ?? ""} vs. ${compareYear}`} description="Una gráfica por categoría, de mayor a menor venta, cada una con su propia escala. Elige aquí cuáles ver (al elegir, cada gráfica muestra sus valores); las que se consultan salen del filtro de categorías.">
      <div className="junta-tab-row"><ScopeTabs label="Subgrupo de F5" value={categoryScope} onChange={setCategoryScope} /><div className="junta-panel-filters junta-inline-filter"><MultiSelectFilter label="Categorías a ver" values={shownCategories} options={panelOptions} emptyLabel="Todas" onChange={setShownCategories} disabled={!panelOptions.length} /></div></div>
      <div className="junta-legend" aria-hidden="true"><span><i style={{ background: compareFill }} />{compareYear}</span><span><i style={{ background: currentFill }} />{year}</span><span><i className="junta-legend-trend" />Tendencia {year}</span></div>
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !categoryPanels.length ? <Empty text="No hay ventas de las categorías elegidas." /> : <div className={`junta-multiples ${categoryPanels.length <= 2 ? "junta-multiples-wide" : ""}`}>{categoryPanels.map((panel) => <figure key={panel.category} className="junta-multiple">
        <figcaption><strong>{panel.category}</strong><span>{formatCompactCurrency(panel.sales)} · {signedPercent(panel.variation)} vs. {compareYear}</span></figcaption>
        <AverageCards caption={averageCaption(panel.rows.length)} items={[{ label: String(year), value: averageOf(panel.rows, "sales"), format: formatCompactCurrency, color: currentFill }, { label: String(compareYear), value: averageOf(panel.rows, "previousSales"), format: formatCompactCurrency, color: compareFill }]} />
        <div className="junta-multiple-chart" role="img" aria-label={`Venta de ${panel.category} por mes`}><ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={addTrends(panel.rows, ["sales"])} margin={{ top: 22, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%" barGap={2}>
            <CartesianGrid vertical={false} stroke={chartColors.grid} />
            <XAxis dataKey="mes" tick={{ ...axisTick, fontSize: 11 }} tickLine={false} axisLine={{ stroke: chartColors.grid }} interval={0} />
            <YAxis tick={{ ...axisTick, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={money} width={72} domain={headroomDomain} />
            <Tooltip cursor={{ fill: "rgb(50 67 84 / .04)" }} contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
            <Bar dataKey="previousSales" name={String(compareYear)} fill={compareFill} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="sales" name={String(year)} fill={currentFill} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            {trendLine("sales", String(year), currentFill)}
            {shownCategories.length > 0 && <Customized component={<ChartLabels labelFormat={formatCompactCurrency} compactFormat={compactMoney} labelFontSize={10} />} />}
          </ComposedChart>
        </ResponsiveContainer></div>
      </figure>)}</div>}
    </Panel>

    <Panel kicker="F6 · HIDROMASAJES" title="Indoor y outdoor por mes" description="Tendencia de las dos categorías de hidromasajes en pesos y en unidades vendidas, del canal completo, solo salas o solo e-commerce.">
      <ScopeTabs label="Subgrupo de F6" value={zoomScope} onChange={setZoomScope} />
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !zoomCategories.length ? <Empty text="Incluye Indoor y Outdoor en el filtro de categorías para ver esta gráfica." /> : <div className="junta-f6">
        <div><h3 className="junta-subtitle">En pesos</h3><AverageCards caption={averageCaption(zoomRows.length)} items={zoomCategories.map((name, index) => ({ label: name, value: averageOf(zoomRows, name), format: formatCompactCurrency, color: chartCategoricalColors[index] }))} /><TrendChart label="Venta de indoor y outdoor por mes en pesos" rows={zoomRows} series={zoomCategories} minWidth={0} colors={chartCategoricalColors} dashes={solidLines} /></div>
        <div><h3 className="junta-subtitle">En unidades</h3><AverageCards caption={averageCaption(zoomUnitRows.length)} items={zoomCategories.map((name, index) => ({ label: name, value: averageOf(zoomUnitRows, name), format: formatAverageCount, color: chartCategoricalColors[index] }))} /><TrendChart label="Unidades de indoor y outdoor por mes" rows={zoomUnitRows} series={zoomCategories} minWidth={0} units colors={chartCategoricalColors} dashes={solidLines} /></div>
      </div>}
    </Panel>

    <Panel kicker="F7 · CATEGORÍAS POR SALA" title={`Venta por categoría ${year ?? ""}`} description="Todas las categorías, de mayor a menor venta en el periodo, para el canal completo, cada sala o el e-commerce. La tabla abre la venta por mes con el total de cada categoría y de cada mes.">
      {f7Tabs.length > 0 && <div className="billing-tabs junta-room-tabs" role="tablist" aria-label="Sala">{f7Tabs.map((name) => <button key={name} type="button" role="tab" aria-selected={activeRoom === name} className={activeRoom === name ? "active" : ""} onClick={() => setRoom(name)}>{roomLabel(name)}</button>)}</div>}
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !roomCategoryTable.length ? <Empty text="No hay ventas por categoría para los filtros seleccionados." /> : <>
        <AverageCards caption="Promedios del periodo" items={[{ label: `Por mes · ${roomMonthTotals.length} ${roomMonthTotals.length === 1 ? "mes" : "meses"}`, value: roomMonthTotals.length ? roomGrandTotal / roomMonthTotals.length : null, format: formatCompactCurrency }, { label: `Por categoría · ${roomCategoryTable.length}`, value: roomGrandTotal / roomCategoryTable.length, format: formatCompactCurrency }]} />
        <div className="junta-chart-scroll"><div className="junta-chart" style={{ height: Math.max(220, roomCategoryTable.length * 34 + 24) }} role="img" aria-label={`Venta por categoría en ${roomLabel(activeRoom ?? "")}`}><ResponsiveContainer width="100%" height="100%">
          <BarChart data={roomCategoryTable} layout="vertical" margin={{ top: 4, right: 88, left: 0, bottom: 4 }} barCategoryGap="22%">
            <CartesianGrid horizontal={false} stroke={chartColors.grid} />
            <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={money} />
            <YAxis type="category" dataKey="category" tick={{ ...axisTick, fill: chartText }} tickLine={false} axisLine={{ stroke: chartColors.grid }} width={170} interval={0} />
            <Tooltip cursor={{ fill: "rgb(50 67 84 / .04)" }} contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
            <Bar dataKey="total" name="Venta" fill={currentFill} radius={[0, 4, 4, 0]} isAnimationActive={false}><LabelList dataKey="total" position="right" formatter={moneyLabel} fontSize={11} fill={chartText} /></Bar>
          </BarChart>
        </ResponsiveContainer></div></div>
        <p className="junta-table-note">Cifras en millones de pesos.</p>
        <div className="billing-table-scroll junta-room-table junta-compact-table"><table className="billing-data-table"><thead><tr><th>Categoría</th>{(data?.months ?? []).map((month) => <th key={month} className="align-right">{shortMonth(month)}</th>)}<th className="align-right">Total</th></tr></thead><tbody>
          {roomCategoryTable.map((item) => <tr key={item.category}><td>{item.category}</td>{item.values.map((value, index) => <td key={index} className="align-right number-cell">{millions(value)}</td>)}<td className="align-right number-cell"><strong>{millions(item.total)}</strong></td></tr>)}
        </tbody><tfoot><tr><th scope="row">Total mes</th>{roomMonthTotals.map((value, index) => <td key={index} className="align-right number-cell"><strong>{millions(value)}</strong></td>)}<td className="align-right number-cell"><strong>{millions(roomGrandTotal)}</strong></td></tr></tfoot></table></div>
      </>}
    </Panel>

    {showRooms && <Panel kicker="F8 · SALAS" title={`Venta total por sala y mes ${year ?? ""}`} description="Todas las categorías. La tabla repite las cifras con el total de cada sala y de cada mes.">
      {loading && !data ? <div className="junta-chart-skeleton billing-skeleton" /> : !roomNames.length ? <Empty text="No hay ventas de salas para los filtros seleccionados." /> : <>
        <AverageCards caption={averageCaption(roomTotals.length)} items={[...roomNames.map((name) => ({ label: name, value: averageOf(roomTotals, name), format: formatCompactCurrency, color: chartRoomColors[roomOrder.indexOf(name)] ?? chartRoomColors[3] })), { label: "Total salas", value: roomTotals.length ? roomTotals.reduce((sum, row) => sum + monthTotal(row), 0) / roomTotals.length : null, format: formatCompactCurrency }]} />
        <TrendChart label="Venta total por sala y mes" rows={roomTotals} series={roomNames} minWidth={width(roomTotals.length, 64)} colors={roomNames.map((name) => chartRoomColors[roomOrder.indexOf(name)] ?? chartRoomColors[3])} dashes={roomNames.map(() => "")} />
        <p className="junta-table-note">Cifras en millones de pesos.</p>
        <div className="billing-table-scroll junta-room-table junta-compact-table"><table className="billing-data-table"><thead><tr><th>Sala</th>{roomTotals.map((row) => <th key={String(row.month)} className="align-right">{String(row.mes)}</th>)}<th className="align-right">Total</th></tr></thead><tbody>
          {[...roomNames].sort((a, b) => roomTotal(b) - roomTotal(a)).map((name) => <tr key={name}><td>{name}</td>{roomTotals.map((row) => <td key={String(row.month)} className="align-right number-cell">{millions(Number(row[name]) || 0)}</td>)}<td className="align-right number-cell"><strong>{millions(roomTotal(name))}</strong></td></tr>)}
        </tbody><tfoot><tr><th scope="row">Total</th>{roomTotals.map((row) => <td key={String(row.month)} className="align-right number-cell"><strong>{millions(monthTotal(row))}</strong></td>)}<td className="align-right number-cell"><strong>{millions(roomNames.reduce((sum, name) => sum + roomTotal(name), 0))}</strong></td></tr></tfoot></table></div>
      </>}
    </Panel>}

    <footer className="billing-footer">
      <span>{data ? `Informe_ventas consultado ${formatDateTime(data.updatedAt)} · Canal B2C, subgrupos Firplak Home y e-commerce` : "Facturación de Informe_ventas"}</span>
      <span><button className="billing-secondary-button small" type="button" onClick={() => void loadData(appliedFilters)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></span>
    </footer>
  </DashboardShell>;
}

function complianceDetail(item: { count: number; includesCurrent: boolean }, range?: string) {
  if (item.count === 0) return `Sin meses con presupuesto${range ? ` de ${range}` : ""} en el periodo`;
  return `Promedio simple de ${item.count} ${item.count === 1 ? "mes" : "meses"}${range ? ` de ${range}` : ""}${item.includesCurrent ? ", con el mes en curso sin cerrar" : ""}`;
}
