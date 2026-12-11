"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, Clock, Database, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MetricCard, MetricSkeleton } from "@/components/dashboard/MetricCard";
import { chartColors, chartTooltipStyle } from "@/lib/brand";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import { formatDateTime, formatMonthName, formatNumber } from "@/lib/dashboard/format";
import { invoiceApprovalNavigation } from "@/lib/dashboard/navigation";
import type { HistoryDay, OperationalPayload } from "@/lib/aprobacion-facturas/types";

// Etiquetas cortas de los módulos en la gráfica, como en la app.
const shortModule: Record<string, string> = {
  "Aprobación de facturas": "Facturas",
  "Aprobación de documentos": "Documentos",
  "Radicados de importación": "Importación",
  "Facturas Viventta": "Viventta",
};

// La app ofrece de 2024 a 2028; el historial existe desde julio de 2026.
const firstYear = 2026;

function currentPeriod() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

const dayFormat = new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
function formatHistoryDay(value: string) {
  return dayFormat.format(new Date(`${value}T00:00:00Z`)).replace(/\./g, "");
}

async function fetchSummary(year: number, month: number) {
  const response = await fetch(`/api/aprobacion-facturas/tiempos?anio=${year}&mes=${month}`, { cache: "no-store" });
  const payload = await readJsonPayload<OperationalPayload & { error?: string }>(response, "La consulta del resumen operativo");
  if (!response.ok) throw new Error(payload.error ?? "No fue posible cargar el resumen operativo.");
  return payload;
}

function TasksTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: { modulo: string; porAprobar: number; porProcesar: number; vencidas: number } }> }) {
  if (!active || !payload?.length) return null;
  const data = payload[0].payload;
  return <div style={chartTooltipStyle} className="ia-chart-tooltip"><strong>{data.modulo}</strong><div><span>Por aprobar</span><b>{formatNumber(data.porAprobar)}</b></div><div><span>Por procesar</span><b>{formatNumber(data.porProcesar)}</b></div><div><span>Vencidas (+2 días hábiles)</span><b>{formatNumber(data.vencidas)}</b></div></div>;
}

function HistoryCells({ item }: { item: Pick<HistoryDay, "nuevas" | "nuevasMes" | "gestionadas" | "gestionadasMes" | "porAprobar" | "vencidas" | "porProcesar" | "digitadasMes" | "digitadores"> & { digitadas: number } }) {
  return <>
    <td className="align-right">+{formatNumber(item.nuevas)}</td>
    <td className="align-right">{formatNumber(item.nuevasMes)}</td>
    <td className="align-right">{formatNumber(item.gestionadas)}</td>
    <td className="align-right">{formatNumber(item.gestionadasMes)}</td>
    <td className="align-right">{formatNumber(item.porAprobar)}</td>
    <td className={`align-right ${item.vencidas ? "ia-negative" : ""}`}>{formatNumber(item.vencidas)}</td>
    <td className="align-right">{formatNumber(item.porProcesar)}</td>
    <td className="align-right number-cell">{formatNumber(item.digitadas)}</td>
    <td className="align-right">{formatNumber(item.digitadasMes)}</td>
    {item.digitadores.map((typist) => <td key={typist.nombre} className="align-right">{formatNumber(typist.digitadas)}</td>)}
  </>;
}

export default function AprobacionTiemposDashboard() {
  const initial = useMemo(currentPeriod, []);
  const [period, setPeriod] = useState(initial);
  const [data, setData] = useState<OperationalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const loadData = useCallback(async (year: number, month: number) => {
    setLoading(true);
    try {
      setData(await fetchSummary(year, month));
      setError("");
    } catch (loadError) {
      setData(null);
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar la información.");
    } finally {
      setLoading(false);
    }
  }, []);

  // El mes y el año consultan al cambiar, como los selectores del historial en la app.
  useEffect(() => { void loadData(period.year, period.month); }, [loadData, period]);

  const years = useMemo(() => Array.from({ length: initial.year - firstYear + 1 }, (_, index) => initial.year - index), [initial.year]);
  const months = useMemo(() => Array.from({ length: 12 }, (_, index) => index + 1), []);
  const typistNames = data?.historial[0]?.digitadores.map((typist) => typist.nombre) ?? ["Mateo", "Duvan", "Jesus"];
  const chartData = (data?.modulos ?? []).map((item) => ({ ...item, label: shortModule[item.modulo] ?? item.modulo }));
  const totals = data?.totales;
  const historyColumns = 10 + typistNames.length;

  return <DashboardShell navigation={invoiceApprovalNavigation} activeHref="/aprobacion-facturas/tiempos" title="Tiempos de aprobación" className="ia-shell">
    <div className="billing-heading-row"><div><div className="billing-eyebrow">CENTRO DE INDICADORES <span>·</span> CONTABILIDAD</div><h1>Tiempos de aprobación</h1><p>Facturas y documentos esperando aprobación o proceso en la app de Contabilidad, vencidas a más de 2 días hábiles y el registro diario del mes.</p></div>
      <div className="billing-heading-actions"><button className="billing-secondary-button" onClick={() => void loadData(period.year, period.month)} disabled={loading}><RefreshCw size={16} className={loading ? "billing-spin" : ""} /> Actualizar datos</button></div></div>

    {error && <div className="billing-alert"><Database size={16} /><span>{error}</span><button onClick={() => void loadData(period.year, period.month)}>Reintentar</button></div>}

    <div className="billing-metrics-grid ia-metrics" aria-busy={loading}>
      {loading && !data ? Array.from({ length: 3 }, (_, index) => <MetricSkeleton key={index} />) : <>
        <MetricCard label="Total por aprobar" value={totals ? formatNumber(totals.porAprobar) : "—"} detail="Documentos esperando revisión del responsable" icon={Clock} />
        <MetricCard label="Total por procesar" value={totals ? formatNumber(totals.porProcesar) : "—"} detail="Aprobados, listos para Contabilidad o SAP" icon={CheckCircle2} />
        <MetricCard label="Vencidas" value={totals ? formatNumber(totals.vencidas) : "—"} detail="Por aprobar hace más de 2 días hábiles" icon={AlertCircle} />
      </>}
    </div>

    <section className="billing-panel ia-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">CARGA OPERATIVA</span><h2>Por módulo</h2><p>Estado actual de cada módulo de la app.</p></div></div>
      <div className="billing-table-scroll"><table className="billing-data-table"><thead><tr><th>Módulo</th><th className="align-right">Por aprobar</th><th className="align-right">Por procesar</th><th className="align-right">Vencidas (+2 días hábiles)</th></tr></thead><tbody>
        {loading && !data ? Array.from({ length: 4 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={4}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : (data?.modulos ?? []).map((item) => <tr key={item.modulo}>
          <td><strong>{item.modulo}</strong></td>
          <td className="align-right number-cell">{formatNumber(item.porAprobar)}</td>
          <td className="align-right number-cell">{formatNumber(item.porProcesar)}</td>
          <td className={`align-right number-cell ${item.vencidas ? "ia-negative" : ""}`}>{formatNumber(item.vencidas)}</td>
        </tr>)}
      </tbody></table></div>
    </section>

    <div className="ia-two-column-grid">
      <section className="billing-panel"><div className="billing-panel-heading"><div><span className="billing-panel-kicker">DISTRIBUCIÓN DE TAREAS</span><h2>Por aprobar y por procesar por módulo</h2></div></div>
        <div className="billing-chart-legend"><span><i style={{ background: chartColors.delivery }} /> Por aprobar</span><span><i style={{ background: chartColors.primary }} /> Por procesar</span></div>
        {loading && !data ? <div className="billing-chart-skeleton"><span /><span /><span /></div> : <div className="billing-chart ia-chart" role="img" aria-label="Documentos por aprobar y por procesar en cada módulo"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barGap={6}>
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis dataKey="label" axisLine={false} tickLine={false} interval={0} tick={{ fill: chartColors.axis, fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} allowDecimals={false} tick={{ fill: chartColors.axis, fontSize: 12 }} width={40} />
          <Tooltip cursor={{ fill: chartColors.grid, opacity: .5 }} content={<TasksTooltip />} />
          <Bar dataKey="porAprobar" name="Por aprobar" fill={chartColors.delivery} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}><LabelList dataKey="porAprobar" position="top" fill={chartColors.axis} fontSize={11} fontWeight={600} /></Bar>
          <Bar dataKey="porProcesar" name="Por procesar" fill={chartColors.primary} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}><LabelList dataKey="porProcesar" position="top" fill={chartColors.axis} fontSize={11} fontWeight={600} /></Bar>
        </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="billing-panel ia-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">RESPONSABLES</span><h2>Por aprobar por persona</h2><p>{totals ? `${formatNumber(totals.porAprobar)} por aprobar en los cuatro módulos` : "Los cuatro módulos"}</p></div></div>
        <div className="billing-table-scroll ia-scroll-list"><table className="billing-data-table"><thead><tr><th>Responsable</th><th className="align-right">Por aprobar</th><th className="align-right">Más de 2 días hábiles</th></tr></thead><tbody>
          {loading && !data ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={3}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : data?.porPersona.length ? data.porPersona.map((item) => <tr key={item.responsable}>
            <td>{item.responsable}</td>
            <td className="align-right number-cell">{formatNumber(item.porAprobar)}</td>
            <td className={`align-right ${item.vencidas ? "ia-negative" : ""}`}>{formatNumber(item.vencidas)}</td>
          </tr>) : <tr><td colSpan={3} className="billing-table-state"><CheckCircle2 size={22} /><strong>Nada por aprobar</strong></td></tr>}
        </tbody></table></div>
      </section>
    </div>

    <section className="billing-panel ia-table-panel"><div className="billing-table-heading"><div><span className="billing-panel-kicker">REGISTRO DIARIO</span><h2>Historial de {formatMonthName(period.month)} {period.year}</h2><p>Foto de cada día al cierre (23:50). Gestionadas = por aprobar del día anterior + nuevas − por aprobar del día. Clic en un día para ver sus módulos.</p></div>
        <div className="ia-period"><label><CalendarDays size={15} /><span>Año</span><select value={period.year} onChange={(event) => { setExpanded(null); setPeriod((current) => ({ ...current, year: Number(event.target.value) })); }}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label><label><span>Mes</span><select value={period.month} onChange={(event) => { setExpanded(null); setPeriod((current) => ({ ...current, month: Number(event.target.value) })); }}>{months.map((month) => <option key={month} value={month}>{formatMonthName(month)}</option>)}</select></label></div></div>
      <div className="billing-table-scroll"><table className="billing-data-table ia-history-table"><thead><tr><th>Fecha</th><th className="align-right">Nuevas (hoy)</th><th className="align-right">Acumuladas (mes)</th><th className="align-right">Gestionadas (hoy)</th><th className="align-right">Gestionadas (mes)</th><th className="align-right">Por aprobar</th><th className="align-right">Alertas (+2 días)</th><th className="align-right">Por procesar</th><th className="align-right">Digitadas</th><th className="align-right">Digitadas (mes)</th>{typistNames.map((name) => <th key={name} className="align-right">Digitadas {name}</th>)}</tr></thead><tbody>
        {loading ? Array.from({ length: 6 }, (_, index) => <tr key={index} className="billing-skeleton-row"><td colSpan={historyColumns}><span className="billing-skeleton billing-skeleton-row-fill" /></td></tr>) : data?.historial.length ? data.historial.map((day) => {
          const open = expanded === day.fecha;
          const toggle = () => setExpanded(open ? null : day.fecha);
          return <Fragment key={day.fecha}>
            <tr tabIndex={0} aria-expanded={open} className={open ? "selected" : ""} onClick={toggle} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); } }}>
              <td><span className="ia-day">{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<strong>{formatHistoryDay(day.fecha)}</strong></span></td>
              <HistoryCells item={day} />
            </tr>
            {open && day.modulos.map((module) => <tr key={`${day.fecha}-${module.modulo}`} className="ia-module-row">
              <td>{module.modulo}</td>
              <HistoryCells item={{ ...module, digitadas: module.digitadores.reduce((sum, typist) => sum + typist.digitadas, 0) }} />
            </tr>)}
          </Fragment>;
        }) : <tr><td colSpan={historyColumns} className="billing-table-state"><CalendarDays size={22} /><strong>No hay registros para este mes</strong><span>El historial se guarda desde julio de 2026.</span></td></tr>}
      </tbody></table></div>
    </section>

    <footer className="billing-footer"><span>{data ? `Datos de la app de Contabilidad consultados ${formatDateTime(data.updatedAt)}` : "Datos en vivo de la app de Contabilidad"}</span><span>Firplak · Portal interno</span></footer>
  </DashboardShell>;
}
