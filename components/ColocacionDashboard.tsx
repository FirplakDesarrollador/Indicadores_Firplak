"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BadgeDollarSign, CircleCheck, CircleX, Database, Filter, ReceiptText, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import MultiSelectFilter from "@/components/dashboard/MultiSelectFilter";
import { chartColors, chartOtherColor, chartSeriesColors, chartTooltipStyle } from "@/lib/brand";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatCompactCurrency, formatDateTime, formatMonthName, formatNumber, formatPercent } from "@/lib/dashboard/format";
import { juntaNavigation } from "@/lib/dashboard/navigation";
import type { FilterOption } from "@/lib/dashboard/options";
import type { ColocacionPayload, MedioFiltro } from "@/lib/informe-junta/types";

type ListKey = "anio" | "mes" | "semana" | "asesor" | "razon";
type Filters = Record<ListKey, string[]> & { medio: MedioFiltro };

// Sin año elegido, la API toma el año en curso y el anterior.
const emptyFilters: Filters = { anio: [], mes: [], semana: [], asesor: [], razon: [], medio: "todos" };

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

async function fetchColocacion(params: URLSearchParams) {
  const response = await fetch(`/api/informe-junta/colocacion?${params.toString()}`, { cache: "no-store" });
  const payload = await readJsonPayload<ColocacionPayload & { error?: string }>(response, "La consulta del CRM");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar la colocación.");
  return payload;
}

// El año en curso en navy; los anteriores en tonos más suaves.
const previousYearColors = [chartColors.secondary, chartOtherColor, chartColors.delivery, "#5A6B6D"];
function yearColor(index: number, total: number) {
  return index === total - 1 ? chartColors.primary : previousYearColors[(total - 2 - index) % previousYearColors.length];
}

const axisTick = { fill: chartColors.axis, fontSize: 12 };
const countLabel = (value: unknown) => (typeof value === "number" && value > 0 ? formatNumber(value) : "");
const ticketLabel = (value: unknown) => (typeof value === "number" && value > 0 ? formatCompactCurrency(value) : "");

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

  useEffect(() => { void loadData(emptyFilters); }, [loadData]);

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
  const reasonSeries = data?.razones.enGrafica ?? [];
  const hasOtherReasons = Boolean(data?.razones.porMes.some((row) => row.otras > 0));
  const reasonRows = useMemo(() => (data?.razones.porMes ?? []).map((row) => ({
    mes: monthLabel(row.mes),
    ...Object.fromEntries(row.valores.map((value, index) => [`r${index}`, value])),
    otras: row.otras,
  })), [data]);
  const resultRows = useMemo(() => (data?.ganadasPerdidas ?? []).map((row) => ({ ...row, mes: monthLabel(row.mes) })), [data]);
  const ticketYears = data?.ticket.anios ?? [];
  const ticketRows = useMemo(() => (data?.ticket.porMes ?? []).map((row) => ({
    mes: formatMonthName(row.mes).slice(0, 3),
    ...Object.fromEntries(row.valores.map((value, index) => [`y${index}`, value.ticket])),
  })), [data]);
  const chartSet = new Set(reasonSeries);
  const periodWidth = Math.max(640, reasonRows.length * 56);

  return <DashboardShell navigation={juntaNavigation} activeHref="/informe-junta/colocacion" title="Colocación" className="junta-shell">
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> CANAL PROPIO B2C</div><h1>Colocación</h1><p>Oportunidades cerradas en el CRM del canal propio por mes de cierre: razones de pérdida, ganadas frente a perdidas y ticket promedio. Es lo que se vende, no lo que se factura.</p></div></div>

    <form className="billing-filterbar" onSubmit={applyFilters}>
      <div className="billing-filterbar-primary">
        <div className="billing-tabs junta-medio" role="tablist" aria-label="Medio del asesor">{medioTabs.map((tab) => <button key={tab.value} type="button" role="tab" aria-selected={draftFilters.medio === tab.value} className={draftFilters.medio === tab.value ? "active" : ""} onClick={() => changeMedio(tab.value)}>{tab.label}</button>)}</div>
        <div className="billing-filter-actions"><button className="billing-reset-button" type="button" onClick={resetFilters} disabled={!isFiltered}>Limpiar</button></div>
      </div>
      <div className="billing-advanced-filters junta-advanced-filters">
        <div className="billing-advanced-filters-heading"><div><Filter size={15} /><span>Más filtros</span></div></div>
        <MultiSelectFilter label="Año de cierre" values={draftFilters.anio} options={yearOptions} emptyLabel="Año actual y anterior" onChange={updateList("anio")} disabled={loading && !options} />
        <MultiSelectFilter label="Mes de cierre" values={draftFilters.mes} options={monthOptions} emptyLabel="Todos los meses" onChange={updateList("mes")} />
        <MultiSelectFilter label="Semana de cierre" values={draftFilters.semana} options={weekOptions} emptyLabel="Todas las semanas" onChange={updateList("semana")} />
        <MultiSelectFilter label="Asignado a" values={draftFilters.asesor} options={advisorOptions} emptyLabel="Todos los asesores" onChange={updateList("asesor")} disabled={loading && !options} labelFor={(value) => advisorName.get(value) ?? value} />
        <MultiSelectFilter label="Razones en la gráfica" values={draftFilters.razon} options={reasonOptions} emptyLabel="Las del 80 % (Pareto)" onChange={updateList("razon")} disabled={loading && !options} />
      </div>
    </form>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(appliedFilters)}>Reintentar</button></div>}

    <div className="junta-metric-row">{loading && !summary ? Array.from({ length: 4 }, (_, index) => <MetricSkeleton key={index} />) : <>
      <MetricCard label="Cerradas ganadas" value={summary ? formatNumber(summary.ganadas) : "—"} detail="Oportunidades por mes de cierre" icon={CircleCheck} />
      <MetricCard label="Cerradas perdidas" value={summary ? formatNumber(summary.perdidas) : "—"} detail="Oportunidades por mes de cierre" icon={CircleX} />
      <MetricCard label="Valor ganado" value={summary ? formatCompactCurrency(summary.valorGanado) : "—"} detail="Monto de las cerradas ganadas" icon={BadgeDollarSign} />
      <MetricCard label="Ticket promedio" value={summary?.ticketPromedio != null ? formatCompactCurrency(summary.ticketPromedio) : "—"} detail="Valor ganado / cerradas ganadas" icon={ReceiptText} />
    </>}</div>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C1 · RAZONES DE CIERRE</span><h2>Razones de cierre por mes de cierre</h2><p>{data?.razones.criterio === "filtro" ? "Razones elegidas en el filtro." : "Razones que suman el 80 % de las perdidas del periodo; el resto va en «Otras razones»."} Cantidad de oportunidades cerradas perdidas.</p></div></div>
      {loading && !data ? <ChartSkeleton /> : !reasonSeries.length ? <EmptyChart text="No hay oportunidades perdidas para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart junta-chart-tall" style={{ minWidth: periodWidth }} role="img" aria-label="Razones de cierre por mes de cierre"><ResponsiveContainer width="100%" height="100%"><BarChart data={reasonRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} width={56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatNumber(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {reasonSeries.map((razon, index) => <Bar key={razon} dataKey={`r${index}`} name={razon} stackId="razones" fill={chartSeriesColors[index % chartSeriesColors.length]} isAnimationActive={false} />)}
        {hasOtherReasons && <Bar dataKey="otras" name="Otras razones" stackId="razones" fill={chartOtherColor} isAnimationActive={false} />}
      </BarChart></ResponsiveContainer></div></div>}
      {data && data.razones.pareto.length > 0 && <div className="billing-table-scroll junta-pareto-table"><table className="billing-data-table"><thead><tr><th>Razón de cierre</th><th className="align-right">Perdidas</th><th className="align-right">Participación</th><th className="align-right">Acumulado</th></tr></thead><tbody>
        {data.razones.pareto.map((item) => <tr key={item.razon} className={chartSet.has(item.razon) ? "junta-in-chart" : ""}><td>{item.razon}</td><td className="align-right number-cell">{formatNumber(item.perdidas)}</td><td className="align-right number-cell">{formatPercent(item.participacion)}</td><td className="align-right number-cell">{formatPercent(item.acumulado)}</td></tr>)}
      </tbody></table></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C2 · RESULTADO</span><h2>Cerradas ganadas vs. cerradas perdidas por mes de cierre</h2><p>Cantidad de oportunidades según su fase.</p></div></div>
      {loading && !data ? <ChartSkeleton /> : !resultRows.length ? <EmptyChart text="No hay meses para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: periodWidth }} role="img" aria-label="Cerradas ganadas y perdidas por mes de cierre"><ResponsiveContainer width="100%" height="100%"><BarChart data={resultRows} margin={{ top: 20, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} width={56} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatNumber(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        <Bar dataKey="ganadas" name="Cerradas ganadas" fill={chartColors.primary} isAnimationActive={false}><LabelList dataKey="ganadas" position="top" formatter={countLabel} fontSize={11} fill={chartColors.axis} /></Bar>
        <Bar dataKey="perdidas" name="Cerradas perdidas" fill={chartColors.secondary} isAnimationActive={false}><LabelList dataKey="perdidas" position="top" formatter={countLabel} fontSize={11} fill={chartColors.axis} /></Bar>
      </BarChart></ResponsiveContainer></div></div>}
    </section>

    <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">C3 · TICKET PROMEDIO</span><h2>Ticket promedio por mes de cierre</h2><p>Valor de las cerradas ganadas dividido por su cantidad, un color por año.</p></div></div>
      {loading && !data ? <ChartSkeleton /> : !ticketRows.length ? <EmptyChart text="No hay meses para los filtros seleccionados." /> : <div className="junta-chart-scroll"><div className="junta-chart" style={{ minWidth: Math.max(640, ticketRows.length * 40 * Math.max(1, ticketYears.length)) }} role="img" aria-label="Ticket promedio por mes de cierre y año"><ResponsiveContainer width="100%" height="100%"><BarChart data={ticketRows} margin={{ top: 20, right: 8, left: 0, bottom: 0 }} barCategoryGap="16%">
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis dataKey="mes" tick={axisTick} tickLine={false} axisLine={{ stroke: chartColors.grid }} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatCompactCurrency(value)} width={84} />
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value: number) => formatCompactCurrency(value)} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {ticketYears.map((year, index) => <Bar key={year} dataKey={`y${index}`} name={String(year)} fill={yearColor(index, ticketYears.length)} isAnimationActive={false}><LabelList dataKey={`y${index}`} position="top" formatter={ticketLabel} fontSize={10} fill={chartColors.axis} /></Bar>)}
      </BarChart></ResponsiveContainer></div></div>}
    </section>

    <footer className="billing-footer">
      <span>{data ? `CRM consultado ${formatDateTime(data.updatedAt)}` : "Datos en vivo del CRM"}{summary && summary.sinFechaCierre > 0 ? ` · ${formatNumber(summary.sinFechaCierre)} oportunidades cerradas del canal propio no tienen fecha de cierre válida y no se cuentan` : ""}</span>
      <span><button className="billing-secondary-button small" type="button" onClick={() => void loadData(appliedFilters)} disabled={loading}><RefreshCw size={15} className={loading ? "billing-spin" : ""} /> Actualizar</button></span>
    </footer>
  </DashboardShell>;
}
