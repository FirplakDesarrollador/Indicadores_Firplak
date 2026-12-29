"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BadgeDollarSign, CircleCheck, CircleX, Database, Filter, ReceiptText, RefreshCw } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Customized, Legend, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import ExportMenu, { type ExportItem } from "@/components/informe-junta/ExportMenu";
import { chartColors, chartLabelInk, chartOtherColor, chartSeriesColors, chartSeriesDashes, chartStackColors, chartTooltipStyle } from "@/lib/brand";
import { addTrends, averageCaption, AverageCards, averageOf, formatAverageCount, ChartLabels, compactMoney, trendLine } from "@/components/informe-junta/charts";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatCompactCurrency, formatDateTime, formatMonthName, formatNumber, formatPercent } from "@/lib/dashboard/format";
import { juntaNavigation } from "@/lib/dashboard/navigation";
import type { FilterOption } from "@/lib/dashboard/options";
import { readStoredFilters, storeFilters } from "@/lib/informe-junta/storage";
import type { Agrupacion, ColocacionPayload, CreadasPayload, Medio, MedioFiltro } from "@/lib/informe-junta/types";

type ListKey = "anio" | "mes" | "semana" | "asesor" | "razon";
type Filters = Record<ListKey, string[]> & { medio: MedioFiltro };

// Sin año elegido, la API toma el año en curso y el anterior.
const emptyFilters: Filters = { anio: [], mes: [], semana: [], asesor: [], razon: [], medio: "todos" };
const storageKey = "informe-junta:colocacion:filtros";
const medioLabels: Record<Medio, string> = { Online: "Digital", Fisico: "Físico", Otros: "Otros" };

const medioTabs: Array<{ value: MedioFiltro; label: string }> = [
  { value: "todos", label: "Todos" },
  { value: "Online", label: "Digital" },
  { value: "Fisico", label: "Físico" },
  { value: "Otros", label: "Otros" },
];

const monthOptions: FilterOption[] = Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: formatMonthName(index + 1) }));
const weekOptions: FilterOption[] = Array.from({ length: 53 }, (_, index) => ({ value: String(index + 1), label: `Semana ${index + 1}` }));

const shortMonth = new Intl.DateTimeFormat("es-CO", { month: "short", timeZone: "UTC" });
function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return `${shortMonth.format(new Date(Date.UTC(year, month - 1, 1))).replace(".", "")} ${String(year).slice(2)}`;
}

function sameFilters(a: Filters, b: Filters) {
  return (Object.keys(a) as Array<keyof Filters>).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

function toParams(filters: Filters) {
  const params = new URLSearchParams();
  for (const key of ["anio", "mes", "semana", "asesor", "razon"] as ListKey[]) for (const value of filters[key]) params.append(key, value);
  if (filters.medio !== "todos") params.set("medio", filters.medio);
  return params;
}

async function fetchCreadas(params: URLSearchParams) {
  const response = await fetch(`/api/informe-junta/colocacion/creadas?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<CreadasPayload & { error?: string }>(response, "La consulta de oportunidades creadas");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar las oportunidades creadas.");
  return payload;
}

// C4: rango de creación (por defecto los últimos 90 días, por semana), guardado en la sesión.
type CreadasRange = { desde: string; hasta: string; agrupar: Agrupacion };
const creadasStorageKey = "informe-junta:colocacion:creadas";
const agrupacionTabs: Array<{ value: Agrupacion; label: string }> = [{ value: "dia", label: "Día" }, { value: "semana", label: "Semana" }, { value: "mes", label: "Mes" }];
function defaultCreadasRange(): CreadasRange {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 89 * 86400000).toISOString().slice(0, 10);
  return { desde: from, hasta: today, agrupar: "semana" };
}
const dayLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
function creadasLabel(clave: string, desde: string, agrupar: Agrupacion) {
  if (agrupar === "mes") return monthLabel(clave);
  if (agrupar === "semana") return `Semana ${Number(clave.slice(6))}`;
  return dayLabel.format(new Date(`${desde}T00:00:00Z`)).replace(".", "");
}

async function fetchColocacion(params: URLSearchParams) {
  const response = await fetch(`/api/informe-junta/colocacion?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<ColocacionPayload & { error?: string }>(response, "La consulta del CRM");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar la colocación.");
  return payload;
}

// El año en curso en navy; los anteriores en tonos más suaves.
// Orden del manual: el año más reciente en navy y los anteriores en sage, navy al 45 % y sage al 45 %.
const previousYearColors = chartSeriesColors.slice(1);
// C1: máximo 4 razones con color propio; el resto suma «Otras razones» (sección 8 del manual).
const maxReasonSeries = 4;
function yearColor(index: number, total: number) {
  return index === total - 1 ? chartColors.primary : previousYearColors[(total - 2 - index) % previousYearColors.length];
}

const axisTick = { fill: chartColors.axis, fontSize: 12 };
// Rótulos de cantidades de toda una gráfica, acomodados para que no se monten (revisión del 2026-12-22).
const countLabels = <Customized component={<ChartLabels labelFormat={(value: number) => formatNumber(value)} />} />;

// C1: cantidad dentro de cada tramo de la barra apilada, si cabe (revisión del 2026-12-14).
type SegmentProps = { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown };
// Texto blanco sobre navy y sage; navy oscuro sobre los tonos claros (navy y sage al 45 %, gris de «Otras»).
function SegmentLabel({ x, y, width, height, value, ink }: SegmentProps & { ink: string }) {
  const h = Number(height);
  const w = Number(width);
  if (typeof value !== "number" || value <= 0 || !Number.isFinite(h) || h < 14 || w < 18) return null;
  return <text x={Number(x) + w / 2} y={Number(y) + h / 2} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600} fill={ink}>{formatNumber(value)}</text>;
}
const segmentInk = (index: number) => (index % 2 === 0 ? chartLabelInk.onDark : chartLabelInk.onLight);

// Selector de medio dentro de una gráfica (C3, C5 y ganadas por asesor). Solo aparece si la hoja está en «Todos».
function MedioTabs({ label, value, onChange }: { label: string; value: MedioFiltro; onChange: (value: MedioFiltro) => void }) {
  return <div className="billing-tabs junta-room-tabs" role="tablist" aria-label={label}>{medioTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={value === tab.value} className={value === tab.value ? "active" : ""} onClick={() => onChange(tab.value)}>{tab.label}</button>)}</div>;
}

type Cell = { ganadas: number; valor: number };
const addCell = (target: Cell, source: Cell) => { target.ganadas += source.ganadas; target.valor += source.valor; };
// Valor corto para rótulos de puntos muy juntos: millones sin decimales.

function ChartSkeleton() {
  return <div className="junta-chart-skeleton billing-skeleton" />;
}

function EmptyChart({ text }: { text: string }) {
  return <div className="junta-chart-empty">{text}</div>;
}

export default function ColocacionDashboard() {
  const [data, setData] = useState<ColocacionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draftFilters, setDraftFilters] = useState<Filters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(emptyFilters);
  const [restored, setRestored] = useState(false);
  const [tableMonths, setTableMonths] = useState<string[]>([]);
  const [closeGrouping, setCloseGrouping] = useState<"semana" | "mes">("semana");
  const [closeMeasure, setCloseMeasure] = useState<"valor" | "ganadas">("valor");
  const [closeMedio, setCloseMedio] = useState<MedioFiltro>("todos");
  const [ticketMedio, setTicketMedio] = useState<MedioFiltro>("todos");
  const [advisorMedio, setAdvisorMedio] = useState<MedioFiltro>("todos");
  const [advisorMeasure, setAdvisorMeasure] = useState<"valor" | "ganadas">("valor");
  const [reasonMonths, setReasonMonths] = useState<string[]>([]);
  const [creadasRange, setCreadasRange] = useState<CreadasRange | null>(null);
  const [creadas, setCreadas] = useState<CreadasPayload | null>(null);
  const [creadasLoading, setCreadasLoading] = useState(true);
  const [creadasError, setCreadasError] = useState("");

  // Respuestas fuera de orden: solo cuenta la última consulta.
  const requestId = useRef(0);
  const loadData = useCallback(async (filters: Filters) => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const payload = await fetchColocacion(toParams(filters));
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
    const initial = stored ? { ...stored, medio: medioTabs.some((tab) => tab.value === stored.medio) ? stored.medio : "todos" } : emptyFilters;
    setDraftFilters(initial);
    setAppliedFilters(initial);
    setRestored(true);
    void loadData(initial);
  }, [loadData]);

  useEffect(() => { if (restored) storeFilters(storageKey, appliedFilters); }, [restored, appliedFilters]);

  // C4 tiene su propio rango de fechas; el medio y los asesores salen de los filtros de la hoja.
  useEffect(() => {
    const stored = readStoredFilters(creadasStorageKey, defaultCreadasRange());
    const valid = stored && /^\d{4}-\d{2}-\d{2}$/.test(stored.desde) && /^\d{4}-\d{2}-\d{2}$/.test(stored.hasta) && agrupacionTabs.some((tab) => tab.value === stored.agrupar);
    setCreadasRange(valid ? stored : defaultCreadasRange());
  }, []);
  const creadasRequest = useRef(0);
  useEffect(() => {
    if (!creadasRange || !restored) return;
    storeFilters(creadasStorageKey, creadasRange);
    const params = new URLSearchParams({ desde: creadasRange.desde, hasta: creadasRange.hasta, agrupar: creadasRange.agrupar });
    if (appliedFilters.medio !== "todos") params.set("medio", appliedFilters.medio);
    for (const id of appliedFilters.asesor) params.append("asesor", id);
    const id = ++creadasRequest.current;
    const timer = setTimeout(() => {
      setCreadasLoading(true);
      fetchCreadas(params)
        .then((payload) => { if (id === creadasRequest.current) { setCreadas(payload); setCreadasError(""); } })
        .catch((loadError: unknown) => { if (id === creadasRequest.current) { setCreadas(null); setCreadasError(loadError instanceof Error ? loadError.message : "No fue posible cargar las oportunidades creadas."); } })
        .finally(() => { if (id === creadasRequest.current) setCreadasLoading(false); });
    }, 400);
    return () => clearTimeout(timer);
  }, [creadasRange, restored, appliedFilters.medio, appliedFilters.asesor]);
  const updateCreadas = (patch: Partial<CreadasRange>) => setCreadasRange((current) => ({ ...(current ?? defaultCreadasRange()), ...patch }));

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

  const yearOptions = useMemo(() => (options?.anios ?? []).map((year) => ({ value: String(year), label: String(year) })), [options]);
  // La lista de asesores se acota al medio elegido.
  const advisorOptions = useMemo(() => (options?.asesores ?? [])
    .filter((item) => draftFilters.medio === "todos" || item.medio === draftFilters.medio)
    .map((item) => ({ value: item.id, label: item.nombre })), [options, draftFilters.medio]);
  const advisorName = useMemo(() => new Map((options?.asesores ?? []).map((item) => [item.id, item.nombre])), [options]);
  const reasonOptions = useMemo(() => (options?.razones ?? []).map((razon) => ({ value: razon, label: razon })), [options]);

  // Enter dentro de un filtro no recarga la página: la consulta ya va sola.
  const applyFilters = (event: FormEvent) => event.preventDefault();
  const resetFilters = () => {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    void loadData(emptyFilters);
  };
  const updateList = (key: ListKey) => (values: string[]) => setDraftFilters((current) => ({ ...current, [key]: values }));
  const changeMedio = (medio: MedioFiltro) => setDraftFilters((current) => ({ ...current, medio, asesor: [] }));

  const summary = data?.summary;
  // Las razones del Pareto (o del filtro) que pasen de 4 se suman a «Otras razones».
  const reasonSeries = (data?.razones.enGrafica ?? []).slice(0, maxReasonSeries);
  const reasonMonthOptions = useMemo(() => (data?.razones.porMes ?? []).map((row) => ({ value: row.mes, label: monthLabel(row.mes) })), [data]);
  const reasonRows = useMemo(() => (data?.razones.porMes ?? []).filter((row) => !reasonMonths.length || reasonMonths.includes(row.mes)).map((row) => ({
    mes: monthLabel(row.mes),
    ...Object.fromEntries(row.valores.slice(0, maxReasonSeries).map((value, index) => [`r${index}`, value])),
    otras: row.otras + row.valores.slice(maxReasonSeries).reduce((sum, value) => sum + value, 0),
  })), [data, reasonMonths]);
  const hasOtherReasons = reasonRows.some((row) => row.otras > 0);
  // C1: la tendencia va sobre el total de perdidas del mes (la pila completa).
  const reasonTrendRows = useMemo(() => addTrends(reasonRows.map((row) => ({ ...row, total: Object.entries(row).reduce((sum, [key, value]) => sum + (key !== "mes" && typeof value === "number" ? value : 0), 0) })), ["total"]), [reasonRows]);
  // Tabla antes de C2: cerradas por mes de creación (sale del mismo servicio del portal que el resto de la hoja).
  const creationRows = useMemo(() => data?.cerradasPorCreacion ?? [], [data]);
  const creationTotal = useMemo(() => creationRows.reduce((sum, row) => ({ ingresadas: sum.ingresadas + row.ingresadas, valorIngresado: sum.valorIngresado + row.valorIngresado, ganadas: sum.ganadas + row.ganadas, valorGanado: sum.valorGanado + row.valorGanado, perdidas: sum.perdidas + row.perdidas }), { ingresadas: 0, valorIngresado: 0, ganadas: 0, valorGanado: 0, perdidas: 0 }), [creationRows]);
  const resultRows = useMemo(() => (data?.ganadasPerdidas ?? []).map((row) => ({ ...row, mes: monthLabel(row.mes) })), [data]);
  // Los selectores de medio de cada gráfica solo aplican cuando la hoja está en «Todos».
  const sheetAll = appliedFilters.medio === "todos";
  const effectiveMedio = (local: MedioFiltro) => (sheetAll ? local : "todos");
  // Ganadas de un mes (AAAA-MM) para un medio, sumando sus asesores.
  const monthCell = useCallback((mes: string, medio: MedioFiltro): Cell => {
    const cell = { ganadas: 0, valor: 0 };
    for (const item of data?.asesoresPorMes.find((row) => row.mes === mes)?.asesores ?? []) if (medio === "todos" || item.medio === medio) addCell(cell, item);
    return cell;
  }, [data]);
  const ticketYears = data?.ticket.anios ?? [];
  const ticketMedioApplied = effectiveMedio(ticketMedio);
  const ticketTable = useMemo(() => (ticketMedioApplied === "todos" ? data?.ticket.porMes ?? [] : (data?.ticket.porMes ?? []).map((row) => ({
    mes: row.mes,
    valores: (data?.ticket.anios ?? []).map((anio) => {
      const cell = monthCell(`${anio}-${String(row.mes).padStart(2, "0")}`, ticketMedioApplied);
      return { ...cell, ticket: cell.ganadas ? cell.valor / cell.ganadas : null };
    }),
  }))), [data, ticketMedioApplied, monthCell]);
  const ticketRows = useMemo(() => ticketTable.map((row) => ({
    mes: formatMonthName(row.mes).slice(0, 3),
    ...Object.fromEntries(row.valores.map((value, index) => [`y${index}`, value.ticket])),
  })), [ticketTable]);
  const chartSet = new Set(reasonSeries);
  const periodWidth = Math.max(640, reasonRows.length * 56);

  // C5: cerradas ganadas por semana o mes de cierre.
  const closeMedioApplied = effectiveMedio(closeMedio);
  const closeRows = useMemo(() => {
    if (closeGrouping === "mes") return (data?.ganadasPerdidas ?? []).map((row) => {
      const cell = closeMedioApplied === "todos" ? { ganadas: row.ganadas, valor: row.valorGanado } : monthCell(row.mes, closeMedioApplied);
      return { periodo: monthLabel(row.mes), ...cell };
    });
    const weeks = (data?.ganadasPorSemana ?? []).map((row) => ({ ...row, ...(closeMedioApplied === "todos" ? {} : row.porMedio[closeMedioApplied]) })).filter((row) => row.ganadas > 0);
    // Con varios años, la semana lleva el año para no repetir "Semana 1".
    const severalYears = new Set(weeks.map((row) => row.anio)).size > 1;
    return weeks.map((row) => ({ periodo: severalYears ? `Semana ${row.semana} · ${String(row.anio).slice(2)}` : `Semana ${row.semana}`, ganadas: row.ganadas, valor: row.valor }));
  }, [data, closeGrouping, closeMedioApplied, monthCell]);
  const closeDense = closeRows.length > 16;

  // C4: una línea por medio (o solo la del medio elegido) y el total.
  const creadasSeries: Array<{ key: "total" | Medio; name: string; color: string }> = appliedFilters.medio === "todos"
    ? [{ key: "total", name: "Total", color: chartSeriesColors[0] }, { key: "Online", name: "Digital", color: chartSeriesColors[1] }, { key: "Fisico", name: "Físico", color: chartSeriesColors[2] }, { key: "Otros", name: "Otros", color: chartSeriesColors[3] }]
    : [{ key: "total", name: medioTabs.find((tab) => tab.value === appliedFilters.medio)?.label ?? "Total", color: chartColors.primary }];
  const creadasRows = useMemo(() => (creadas?.puntos ?? []).map((row) => ({ ...row, periodo: creadasLabel(row.clave, row.desde, creadas?.agrupar ?? "semana") })), [creadas]);

  // Tabla de meses de cierre: los meses elegidos (por defecto el último con ganadas) y sus asesores.
  const advisorMonths = useMemo(() => data?.asesoresPorMes ?? [], [data]);
  const tableMonthOptions = useMemo(() => advisorMonths.map((row) => ({ value: row.mes, label: monthLabel(row.mes) })), [advisorMonths]);
  // Por defecto, los meses del año más reciente.
  const shownMonths = useMemo(() => {
    const chosen = tableMonths.filter((mes) => advisorMonths.some((row) => row.mes === mes));
    const latestYear = advisorMonths.at(-1)?.mes.slice(0, 4);
    return chosen.length ? advisorMonths.filter((row) => chosen.includes(row.mes)) : advisorMonths.filter((row) => row.mes.startsWith(`${latestYear}-`));
  }, [advisorMonths, tableMonths]);
  // Asesores en filas y meses en columnas, con total por fila y por columna, de mayor a menor valor ganado.
  const advisorMedioApplied = effectiveMedio(advisorMedio);
  const advisorPivot = useMemo(() => {
    const rows = new Map<string, { id: string; nombre: string; medio: Medio; cells: Cell[]; total: Cell }>();
    shownMonths.forEach((month, index) => {
      for (const item of month.asesores) {
        if (advisorMedioApplied !== "todos" && item.medio !== advisorMedioApplied) continue;
        const row = rows.get(item.id) ?? { id: item.id, nombre: item.nombre, medio: item.medio, cells: shownMonths.map(() => ({ ganadas: 0, valor: 0 })), total: { ganadas: 0, valor: 0 } };
        addCell(row.cells[index], item);
        addCell(row.total, item);
        rows.set(item.id, row);
      }
    });
    const list = Array.from(rows.values()).sort((a, b) => (advisorMeasure === "valor" ? b.total.valor - a.total.valor : b.total.ganadas - a.total.ganadas) || b.total.valor - a.total.valor || a.nombre.localeCompare(b.nombre, "es"));
    const columnTotals = shownMonths.map((_, index) => list.reduce((cell, row) => { addCell(cell, row.cells[index]); return cell; }, { ganadas: 0, valor: 0 }));
    const total = columnTotals.reduce((cell, item) => { addCell(cell, item); return cell; }, { ganadas: 0, valor: 0 });
    return { rows: list, columnTotals, total };
  }, [shownMonths, advisorMedioApplied, advisorMeasure]);
  const advisorValue = (cell: Cell) => (advisorMeasure === "valor" ? (cell.valor ? formatCompactCurrency(cell.valor) : "—") : (cell.ganadas ? formatNumber(cell.ganadas) : "—"));

  // Exportar: una hoja por gráfica con las cifras que se ven, y los filtros activos.
  const exportFilters: Array<[string, string]> = [
    ["Medio", medioTabs.find((tab) => tab.value === appliedFilters.medio)?.label ?? "Todos"],
    ["Años de cierre", appliedFilters.anio.join(", ") || "Año actual y anterior"],
    ["Meses de cierre", appliedFilters.mes.length ? appliedFilters.mes.map((month) => formatMonthName(Number(month))).join(", ") : "Todos"],
    ["Semanas de cierre", appliedFilters.semana.join(", ") || "Todas"],
    ["Asignado a", appliedFilters.asesor.map((id) => advisorName.get(id) ?? id).join(", ") || "Todos"],
    ["Razones en la gráfica", appliedFilters.razon.join(", ") || "Las del 80 % (Pareto)"],
    ["C4: fecha de creación", creadas ? `${creadas.desde} a ${creadas.hasta}` : ""],
  ];
  const exportItems: ExportItem[] = data ? [
    { id: "resumen", label: "Resumen", build: () => ({
      columns: [{ header: "Indicador" }, { header: "Cantidad", format: "integer" }, { header: "Valor", format: "money" }],
      rows: [["Cerradas ganadas", data.summary.ganadas, data.summary.valorGanado], ["Cerradas perdidas", data.summary.perdidas, null], ["Ticket promedio", null, data.summary.ticketPromedio], ["Cerradas sin fecha de cierre válida", data.summary.sinFechaCierre, null]],
    }) },
    { id: "c1", label: "C1 Razones por mes", build: () => ({
      columns: [{ header: "Mes de cierre" }, ...data.razones.enGrafica.map((razon) => ({ header: razon, format: "integer" as const })), { header: "Otras razones", format: "integer" }],
      rows: data.razones.porMes.map((row) => [monthLabel(row.mes), ...row.valores, row.otras]),
    }) },
    { id: "pareto", label: "C1 Pareto de razones", build: () => ({
      columns: [{ header: "Razón de cierre" }, { header: "Perdidas", format: "integer" }, { header: "Participación", format: "percent" }, { header: "Acumulado", format: "percent" }],
      rows: data.razones.pareto.map((item) => [item.razon, item.perdidas, item.participacion, item.acumulado]),
    }) },
    { id: "creacion", label: "Tasa de cierre por mes de creación", build: () => ({
      columns: [{ header: "Mes de creación" }, { header: "Ingresadas", format: "integer" }, { header: "Cerradas ganadas", format: "integer" }, { header: "Cerradas perdidas", format: "integer" }, { header: "Tasa de cierre (cantidad)", format: "percent" }, { header: "Valor ingresado", format: "money" }, { header: "Valor ganado", format: "money" }, { header: "Tasa de cierre (valor)", format: "percent" }],
      rows: (data.cerradasPorCreacion ?? []).map((row) => [monthLabel(row.mes), row.ingresadas, row.ganadas, row.perdidas, row.ingresadas ? row.ganadas / row.ingresadas : null, row.valorIngresado, row.valorGanado, row.valorIngresado ? row.valorGanado / row.valorIngresado : null]),
    }) },
    { id: "c2", label: "C2 Ganadas vs perdidas", build: () => ({
      columns: [{ header: "Mes de cierre" }, { header: "Cerradas ganadas", format: "integer" }, { header: "Cerradas perdidas", format: "integer" }],
      rows: data.ganadasPerdidas.map((row) => [monthLabel(row.mes), row.ganadas, row.perdidas]),
    }) },
    { id: "c5", label: `C5 Ganadas por ${closeGrouping === "semana" ? "semana" : "mes"} de cierre`, build: () => ({
      columns: [{ header: closeGrouping === "semana" ? "Semana de cierre" : "Mes de cierre" }, { header: "Cerradas ganadas", format: "integer" }, { header: "Valor ganado", format: "money" }],
      rows: closeRows.map((row) => [row.periodo, row.ganadas, row.valor]),
    }) },
    ...(creadas ? [{ id: "c4", label: "C4 Oportunidades creadas", build: (): ReturnType<ExportItem["build"]> => ({
      columns: [{ header: `Fecha de creación (${agrupacionTabs.find((tab) => tab.value === creadas.agrupar)?.label.toLowerCase()})` }, { header: "Desde" }, { header: "Total", format: "integer" }, { header: "Digital", format: "integer" }, { header: "Físico", format: "integer" }, { header: "Otros", format: "integer" }],
      rows: creadasRows.map((row) => [row.periodo, row.desde, row.total, row.Online, row.Fisico, row.Otros]),
    }) }] : []),
    { id: "asesores", label: "Ganadas por asesor y mes", build: () => ({
      columns: [{ header: "Asesor" }, { header: "Medio" }, ...shownMonths.flatMap((month) => [{ header: `${monthLabel(month.mes)} cantidad`, format: "integer" as const }, { header: `${monthLabel(month.mes)} valor`, format: "money" as const }]), { header: "Total cantidad", format: "integer" }, { header: "Total valor", format: "money" }],
      rows: [
        ...advisorPivot.rows.map((row) => [row.nombre, medioLabels[row.medio], ...row.cells.flatMap((cell) => [cell.ganadas, cell.valor]), row.total.ganadas, row.total.valor]),
        ["Total", "", ...advisorPivot.columnTotals.flatMap((cell) => [cell.ganadas, cell.valor]), advisorPivot.total.ganadas, advisorPivot.total.valor],
      ],
    }) },
    { id: "c3", label: "C3 Ticket promedio", build: () => ({
      columns: [{ header: "Mes" }, ...data.ticket.anios.flatMap((anio) => [{ header: `Ganadas ${anio}`, format: "integer" as const }, { header: `Valor ${anio}`, format: "money" as const }, { header: `Ticket ${anio}`, format: "money" as const }])],
      rows: ticketTable.map((row) => [formatMonthName(row.mes), ...row.valores.flatMap((value) => [value.ganadas, value.valor, value.ticket])]),
    }) },
  ] : [];

  return <DashboardShell navigation={juntaNavigation} activeHref="/informe-junta/colocacion" title="Colocación" className="junta-shell">
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> CANAL PROPIO B2C</div><h1>Colocación</h1><p>Oportunidades cerradas en el CRM del canal propio por mes de cierre: razones de pérdida, ganadas frente a perdidas y ticket promedio. Es lo que se vende, no lo que se factura.</p></div></div>

    <form className="billing-filterbar" onSubmit={applyFilters}>
      <div className="billing-filterbar-primary">
        <div className="billing-tabs junta-medio" role="tablist" aria-label="Medio del asesor">{medioTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={draftFilters.medio === tab.value} className={draftFilters.medio === tab.value ? "active" : ""} onClick={() => changeMedio(tab.value)}>{tab.label}</button>)}</div>
        <div className="billing-filter-actions"><ExportMenu fileName="informe-junta-colocacion.xlsx" filters={exportFilters} items={exportItems} disabled={!data} /><button className="billing-reset-button" type="button" onClick={resetFilters} disabled={!isFiltered}>Limpiar</button></div>
      </div>
      <div className="billing-advanced-filters junta-advanced-filters">
        <div className="billing-advanced-filters-heading"><div><Filter size={15} /><span>Más filtros</span></div></div>
        <MultiSelectFilter label="Año de cierre" values={draftFilters.anio} options={yearOptions} emptyLabel="Año actual y anterior" onChange={updateList("anio")} disabled={loading && !options} />
        <MultiSelectFilter label="Mes de cierre" values={draftFilters.mes} options={monthOptions} emptyLabel="Todos los meses" onChange={updateList("mes")} />
        <MultiSelectFilter label="Semana de cierre" values={draftFilters.semana} options={weekOptions} emptyLabel="Todas las semanas" onChange={updateList("semana")} />
        <MultiSelectFilter label="Asignado a" values={draftFilters.asesor} options={advisorOptions} emptyLabel="Todos los asesores" onChange={updateList("asesor")} disabled={loading && !options} labelFor={(value) => advisorName.get(value) ?? value} />
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(appliedFilters)}>Reintentar</button></div>}

    <div className="junta-metric-row">{loading && !summary ? Array.from({ length: 4 }, (_, index) => <MetricSkeleton key={index} />) : <>
      <MetricCard label="Cerradas ganadas" value={summary ? formatNumber(summary.ganadas) : "—"} detail="Oportunidades por mes de cierre" icon={CircleCheck} />
      <MetricCard label="Cerradas perdidas" value={summary ? formatNumber(summary.perdidas) : "—"} detail="Oportunidades por mes de cierre" icon={CircleX} />
      <MetricCard label="Valor ganado" value={summary ? formatCompactCurrency(summary.valorGanado) : "—"} detail="Monto de las cerradas ganadas" icon={BadgeDollarSign} />
      <MetricCard label="Ticket promedio" value={summary?.ticketPromedio != null ? formatCompactCurrency(summary.ticketPromedio) : "—"} detail="Valor ganado / cerradas ganadas" icon={ReceiptText} />
    </>}</div>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C1 · RAZONES DE CIERRE</span><h2>Razones de cierre por mes de cierre</h2><p>{data?.razones.criterio === "filtro" ? "Razones elegidas en el filtro." : "Las razones que más pesan en el 80 % de las perdidas (hasta 4); el resto va en «Otras razones». La tabla trae todas."} Cantidad de oportunidades cerradas perdidas.</p></div></div>
      <div className="junta-panel-filters">
        <MultiSelectFilter label="Razones de cierre" values={draftFilters.razon} options={reasonOptions} emptyLabel="Las del 80 % (Pareto)" onChange={updateList("razon")} disabled={loading && !options} />
        <MultiSelectFilter label="Meses de cierre" values={reasonMonths} options={reasonMonthOptions} emptyLabel="Todos los meses" onChange={setReasonMonths} disabled={!reasonMonthOptions.length} />
      </div>
      {reasonRows.length > 0 && <AverageCards caption={averageCaption(reasonRows.length)} items={[{ label: "Total perdidas", value: averageOf(reasonTrendRows, "total"), format: formatAverageCount }, ...reasonSeries.map((razon, index) => ({ label: razon, value: averageOf(reasonRows, `r${index}`), format: formatAverageCount, color: chartStackColors[index] })), ...(hasOtherReasons ? [{ label: "Otras razones", value: averageOf(reasonRows, "otras"), format: formatAverageCount, color: chartOtherColor }] : [])]} />}
      {loading && !data ? <ChartSkeleton /> : !reasonSeries.length ? <EmptyChart text="No hay oportunidades perdidas para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart junta-chart-tall" style={{ minWidth: periodWidth }} role="img" aria-label="Razones de cierre por mes de cierre"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={reasonTrendRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} width={56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatNumber(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {reasonSeries.map((razon, index) => <Bar key={razon} dataKey={`r${index}`} name={razon} stackId="razones" fill={chartStackColors[index]} stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}><LabelList dataKey={`r${index}`} content={(props: SegmentProps) => <SegmentLabel {...props} ink={segmentInk(index)} />} /></Bar>)}
        {hasOtherReasons && <Bar dataKey="otras" name="Otras razones" stackId="razones" fill={chartOtherColor} stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}><LabelList dataKey="otras" content={(props: SegmentProps) => <SegmentLabel {...props} ink={chartLabelInk.onLight} />} /></Bar>}
        {trendLine("total", "del total de perdidas", chartColors.primary)}
      </ComposedChart></ResponsiveContainer></div></div>}
      {data && data.razones.pareto.length > 0 && <div className="billing-table-scroll junta-pareto-table"><table className="billing-data-table"><thead><tr><th>Razón de cierre</th><th className="align-right">Perdidas</th><th className="align-right">Participación</th><th className="align-right">Acumulado</th></tr></thead><tbody>
        {data.razones.pareto.map((item) => <tr key={item.razon} className={chartSet.has(item.razon) ? "junta-in-chart" : ""}><td>{item.razon}</td><td className="align-right number-cell">{formatNumber(item.perdidas)}</td><td className="align-right number-cell">{formatPercent(item.participacion)}</td><td className="align-right number-cell">{formatPercent(item.acumulado)}</td></tr>)}
      </tbody></table></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">TASA DE CIERRE POR MES DE CREACIÓN</span><h2>Cerradas ganadas vs. cerradas perdidas por mes de creación</h2><p>Oportunidades del canal propio según el mes en que se crearon en el CRM: cuántas ingresaron, cuántas ya terminaron ganadas o perdidas y la tasa de cierre (ganadas sobre lo que ingresó ese mes, en cantidad y en valor). Responde a los filtros de año, mes, medio y asesor de la hoja (aquí aplicados al mes de creación); no al de semana. Incluye las cerradas sin fecha de cierre válida, que C2 no puede ubicar en un mes.</p></div></div>
      {data && creationRows.length > 0 && <div className="junta-ticket-cards">
        <MetricCard label="Tasa de cierre por cantidad" value={creationTotal.ingresadas ? formatPercent(creationTotal.ganadas / creationTotal.ingresadas) : "—"} detail={`${formatNumber(creationTotal.ganadas)} ganadas de ${formatNumber(creationTotal.ingresadas)} oportunidades ingresadas`} icon={CircleCheck} />
        <MetricCard label="Tasa de cierre por valor" value={creationTotal.valorIngresado ? formatPercent(creationTotal.valorGanado / creationTotal.valorIngresado) : "—"} detail={`${formatCompactCurrency(creationTotal.valorGanado)} ganados de ${formatCompactCurrency(creationTotal.valorIngresado)} ingresados`} icon={BadgeDollarSign} />
      </div>}
      {creationRows.length > 0 && <AverageCards caption={averageCaption(creationRows.length)} items={[{ label: "Ingresadas", value: averageOf(creationRows, "ingresadas"), format: formatAverageCount }, { label: "Cerradas ganadas", value: averageOf(creationRows, "ganadas"), format: formatAverageCount }, { label: "Cerradas perdidas", value: averageOf(creationRows, "perdidas"), format: formatAverageCount }, { label: "Valor ingresado", value: averageOf(creationRows, "valorIngresado"), format: formatCompactCurrency }, { label: "Valor ganado", value: averageOf(creationRows, "valorGanado"), format: formatCompactCurrency }]} />}
      {loading && !data ? <ChartSkeleton /> : !creationRows.length ? <EmptyChart text="No hay oportunidades creadas en el periodo." /> : <div className="billing-table-scroll junta-room-table junta-compact-table junta-creation-table"><table className="billing-data-table"><thead><tr><th>Mes de creación</th><th className="align-right">Ingresadas</th><th className="align-right">Cerradas ganadas</th><th className="align-right">Cerradas perdidas</th><th className="align-right">Tasa de cierre (cantidad)</th><th className="align-right">Valor ingresado</th><th className="align-right">Valor ganado</th><th className="align-right">Tasa de cierre (valor)</th></tr></thead>
        <tbody>{creationRows.map((row) => <tr key={row.mes}><td>{monthLabel(row.mes)}</td><td className="align-right number-cell">{formatNumber(row.ingresadas)}</td><td className="align-right number-cell">{formatNumber(row.ganadas)}</td><td className="align-right number-cell">{formatNumber(row.perdidas)}</td><td className="align-right number-cell">{row.ingresadas ? formatPercent(row.ganadas / row.ingresadas) : "—"}</td><td className="align-right number-cell">{formatCompactCurrency(row.valorIngresado)}</td><td className="align-right number-cell">{formatCompactCurrency(row.valorGanado)}</td><td className="align-right number-cell">{row.valorIngresado ? formatPercent(row.valorGanado / row.valorIngresado) : "—"}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td className="align-right number-cell">{formatNumber(creationTotal.ingresadas)}</td><td className="align-right number-cell">{formatNumber(creationTotal.ganadas)}</td><td className="align-right number-cell">{formatNumber(creationTotal.perdidas)}</td><td className="align-right number-cell">{creationTotal.ingresadas ? formatPercent(creationTotal.ganadas / creationTotal.ingresadas) : "—"}</td><td className="align-right number-cell">{formatCompactCurrency(creationTotal.valorIngresado)}</td><td className="align-right number-cell">{formatCompactCurrency(creationTotal.valorGanado)}</td><td className="align-right number-cell">{creationTotal.valorIngresado ? formatPercent(creationTotal.valorGanado / creationTotal.valorIngresado) : "—"}</td></tr></tfoot>
      </table></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C2 · RESULTADO</span><h2>Cerradas ganadas vs. cerradas perdidas por mes de cierre</h2><p>Cantidad de oportunidades según su fase.</p></div></div>
      {resultRows.length > 0 && <AverageCards caption={averageCaption(resultRows.length)} items={[{ label: "Cerradas ganadas", value: averageOf(resultRows, "ganadas"), format: formatAverageCount, color: chartColors.primary }, { label: "Cerradas perdidas", value: averageOf(resultRows, "perdidas"), format: formatAverageCount, color: chartColors.secondary }]} />}
      {loading && !data ? <ChartSkeleton /> : !resultRows.length ? <EmptyChart text="No hay meses para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: periodWidth }} role="img" aria-label="Cerradas ganadas y perdidas por mes de cierre"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={addTrends(resultRows, ["ganadas", "perdidas"])} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} width={56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatNumber(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        <Bar dataKey="ganadas" name="Cerradas ganadas" fill={chartColors.primary} isAnimationActive={false} />
        <Bar dataKey="perdidas" name="Cerradas perdidas" fill={chartColors.secondary} isAnimationActive={false} />
        {trendLine("ganadas", "ganadas", chartColors.primary)}
        {trendLine("perdidas", "perdidas", chartColors.secondary)}
        {countLabels}
      </ComposedChart></ResponsiveContainer></div></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C5 · COLOCADO</span><h2>Cerradas ganadas por {closeGrouping === "semana" ? "semana" : "mes"} de cierre</h2><p>{closeMeasure === "valor" ? "Valor colocado de las cerradas ganadas." : "Cantidad de cerradas ganadas."} Responde a los filtros de asesor, año, mes y semana de la hoja; el canal se elige aquí.</p></div></div>
      {sheetAll && <MedioTabs label="Canal de C5" value={closeMedio} onChange={setCloseMedio} />}
      <div className="billing-tabs junta-room-tabs" role="tablist" aria-label="Agrupar C5">{(["semana", "mes"] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={closeGrouping === value} className={closeGrouping === value ? "active" : ""} onClick={() => setCloseGrouping(value)}>{value === "semana" ? "Por semana" : "Por mes"}</button>)}
        <span className="junta-tab-separator" aria-hidden="true" />
        {(["valor", "ganadas"] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={closeMeasure === value} className={closeMeasure === value ? "active" : ""} onClick={() => setCloseMeasure(value)}>{value === "valor" ? "Valor" : "Cantidad"}</button>)}</div>
      {closeRows.length > 0 && <AverageCards caption={averageCaption(closeRows.length, closeGrouping === "semana" ? "semana" : "mes")} items={[{ label: closeMeasure === "valor" ? "Valor ganado" : "Cerradas ganadas", value: averageOf(closeRows, closeMeasure), format: closeMeasure === "valor" ? formatCompactCurrency : formatAverageCount, color: chartColors.primary }]} />}
      {loading && !data ? <ChartSkeleton /> : !closeRows.length ? <EmptyChart text="No hay cerradas ganadas para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: Math.max(640, closeRows.length * (closeGrouping === "semana" ? 52 : 72)) }} role="img" aria-label="Cerradas ganadas por periodo de cierre"><ResponsiveContainer width="100%" height="100%"><LineChart data={addTrends(closeRows, [closeMeasure])} margin={{ top: 28, right: 24, left: 0, bottom: closeGrouping === "semana" ? 24 : 0 }}>
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="periodo" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} interval={0} angle={closeGrouping === "semana" ? -40 : 0} textAnchor={closeGrouping === "semana" ? "end" : "middle"} height={closeGrouping === "semana" ? 56 : 30} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => (closeMeasure === "valor" ? formatCompactCurrency(value) : formatNumber(value))} width={closeMeasure === "valor" ? 84 : 56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => (closeMeasure === "valor" ? formatCompactCurrency(value) : formatNumber(value))} />
        <Line dataKey={closeMeasure} name={closeMeasure === "valor" ? "Valor ganado" : "Cerradas ganadas"} stroke={chartColors.primary} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        {trendLine(closeMeasure, "", chartColors.primary)}
        {closeMeasure === "valor" ? <Customized component={<ChartLabels labelFormat={formatCompactCurrency} compactFormat={compactMoney} labelFontSize={closeDense ? 10 : 11} />} /> : countLabels}
      </LineChart></ResponsiveContainer></div></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">GANADAS POR ASESOR</span><h2>Cerradas ganadas por asesor y mes de cierre</h2><p>Un asesor por fila, de mayor a menor según la medida elegida (valor o cantidad), con el total de cada asesor y de cada mes. Por defecto, los meses del año más reciente.</p></div></div>
      <div className="junta-panel-filters">
        {tableMonthOptions.length > 0 && <MultiSelectFilter label="Meses de cierre" values={tableMonths} options={tableMonthOptions} emptyLabel="Año más reciente" onChange={setTableMonths} />}
      </div>
      <div className="junta-tab-row">
        {sheetAll && <MedioTabs label="Medio de la tabla de asesores" value={advisorMedio} onChange={setAdvisorMedio} />}
        <div className="billing-tabs junta-room-tabs" role="tablist" aria-label="Medida de la tabla de asesores">{(["valor", "ganadas"] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={advisorMeasure === value} className={advisorMeasure === value ? "active" : ""} onClick={() => setAdvisorMeasure(value)}>{value === "valor" ? "Valor" : "Cantidad"}</button>)}</div>
      </div>
      {advisorPivot.rows.length > 0 && <AverageCards caption="Promedios de los meses de la tabla" items={[{ label: `Por mes · ${shownMonths.length} ${shownMonths.length === 1 ? "mes" : "meses"}`, value: (advisorMeasure === "valor" ? advisorPivot.total.valor : advisorPivot.total.ganadas) / Math.max(1, shownMonths.length), format: advisorMeasure === "valor" ? formatCompactCurrency : formatAverageCount }, { label: `Por asesor · ${advisorPivot.rows.length}`, value: (advisorMeasure === "valor" ? advisorPivot.total.valor : advisorPivot.total.ganadas) / advisorPivot.rows.length, format: advisorMeasure === "valor" ? formatCompactCurrency : formatAverageCount }]} />}
      {loading && !data ? <ChartSkeleton /> : !advisorPivot.rows.length ? <EmptyChart text="No hay cerradas ganadas para los filtros seleccionados." /> : <div className="billing-table-scroll junta-room-table junta-pivot-table"><table className="billing-data-table"><thead><tr><th>Asesor</th><th>Medio</th>{shownMonths.map((month) => <th key={month.mes} className="align-right">{monthLabel(month.mes)}</th>)}<th className="align-right">Total</th></tr></thead>
        <tbody>{advisorPivot.rows.map((row) => <tr key={row.id || "sin-asesor"}><td>{row.nombre}</td><td>{medioLabels[row.medio]}</td>{row.cells.map((cell, index) => <td key={shownMonths[index].mes} className="align-right number-cell">{advisorValue(cell)}</td>)}<td className="align-right number-cell"><strong>{advisorValue(row.total)}</strong></td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td />{advisorPivot.columnTotals.map((cell, index) => <td key={shownMonths[index].mes} className="align-right number-cell">{advisorValue(cell)}</td>)}<td className="align-right number-cell">{advisorValue(advisorPivot.total)}</td></tr></tfoot>
      </table></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C3 · TICKET PROMEDIO</span><h2>Ticket promedio por mes de cierre</h2><p>Valor de las cerradas ganadas dividido por su cantidad, un color por año.</p></div></div>
      {sheetAll && <MedioTabs label="Medio de C3" value={ticketMedio} onChange={setTicketMedio} />}
      {ticketRows.length > 0 && <AverageCards caption={averageCaption(ticketRows.length)} items={ticketYears.map((year, index) => ({ label: String(year), value: averageOf(ticketRows, `y${index}`), format: formatCompactCurrency, color: yearColor(index, ticketYears.length) }))} />}
      {loading && !data ? <ChartSkeleton /> : !ticketRows.length ? <EmptyChart text="No hay meses para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: Math.max(640, ticketRows.length * 40 * Math.max(1, ticketYears.length)) }} role="img" aria-label="Ticket promedio por mes de cierre y año"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={addTrends(ticketRows, ticketYears.length ? [`y${ticketYears.indexOf(Math.max(...ticketYears))}`] : [])} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="16%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatCompactCurrency(value)} width={84} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {ticketYears.map((year, index) => <Bar key={year} dataKey={`y${index}`} name={String(year)} fill={yearColor(index, ticketYears.length)} isAnimationActive={false} />)}
        {/* Tendencia solo del año en curso (el más reciente). */}
        {ticketYears.length > 0 && trendLine(`y${ticketYears.indexOf(Math.max(...ticketYears))}`, String(Math.max(...ticketYears)), yearColor(ticketYears.indexOf(Math.max(...ticketYears)), ticketYears.length))}
        <Customized component={<ChartLabels labelFormat={formatCompactCurrency} compactFormat={compactMoney} labelFontSize={10} />} />
      </ComposedChart></ResponsiveContainer></div></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C4 · INGRESO</span><h2>Oportunidades que ingresan por fecha de creación</h2><p>Oportunidades del canal propio creadas en el CRM en el rango elegido, abiertas o cerradas{creadas ? ` (${formatNumber(creadas.total)} en total)` : ""}. Responde a los filtros de medio y asesor de la hoja; no a los de cierre.</p></div></div>
      <div className="junta-range">
        <label className="junta-select"><span>Desde</span><input type="date" value={creadasRange?.desde ?? ""} max={creadasRange?.hasta} onChange={(event) => event.target.value && updateCreadas({ desde: event.target.value })} /></label>
        <label className="junta-select"><span>Hasta</span><input type="date" value={creadasRange?.hasta ?? ""} min={creadasRange?.desde} onChange={(event) => event.target.value && updateCreadas({ hasta: event.target.value })} /></label>
        <div className="billing-tabs junta-medio" role="tablist" aria-label="Agrupar C4">{agrupacionTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={creadasRange?.agrupar === tab.value} className={creadasRange?.agrupar === tab.value ? "active" : ""} onClick={() => updateCreadas({ agrupar: tab.value })}>{tab.label}</button>)}</div>
      </div>
      {creadasError && <div className="billing-alert"><Database size={16} /><span>{creadasError}</span></div>}
      {creadasRows.length > 0 && <AverageCards caption={averageCaption(creadasRows.length, creadas?.agrupar === "dia" ? "día" : creadas?.agrupar === "semana" ? "semana" : "mes")} items={creadasSeries.map((series) => ({ label: series.name, value: averageOf(creadasRows, series.key), format: formatAverageCount, color: series.color }))} />}
      {creadasLoading && !creadas ? <ChartSkeleton /> : !creadasRows.length ? <EmptyChart text="No hay datos para el rango elegido." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: Math.max(640, creadasRows.length * (creadas?.agrupar === "dia" ? 34 : 48)) }} role="img" aria-label="Oportunidades creadas por fecha de creación"><ResponsiveContainer width="100%" height="100%"><LineChart data={addTrends(creadasRows, creadasSeries.map((series) => series.key))} margin={{ top: 24, right: 16, left: 0, bottom: 24 }}>
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="periodo" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} interval={0} angle={-40} textAnchor="end" height={56} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} width={56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatNumber(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {creadasSeries.map((series, index) => <Line key={series.key} dataKey={series.key} name={series.name} stroke={series.color} strokeDasharray={chartSeriesDashes[index]} strokeWidth={2} dot={{ r: 2.5, strokeDasharray: "" }} isAnimationActive={false} />)}
        {creadasSeries.map((series) => trendLine(series.key, series.name, series.color))}
        <Customized component={<ChartLabels labelFormat={(value: number) => formatNumber(value)} labelFontSize={creadasRows.length > 20 ? 10 : 11} />} />
      </LineChart></ResponsiveContainer></div></div>}
    </section>

    <footer className="billing-footer">
      <span>{data ? `CRM consultado ${formatDateTime(data.updatedAt)}` : "Datos en vivo del CRM"}{summary && summary.sinFechaCierre > 0 ? ` · ${formatNumber(summary.sinFechaCierre)} oportunidades cerradas del canal propio no tienen fecha de cierre válida y no se cuentan` : ""}</span>
      <span><button className="billing-secondary-button small" type="button" onClick={() => void loadData(appliedFilters)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></span>
    </footer>
  </DashboardShell>;
}
