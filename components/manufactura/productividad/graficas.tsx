'use client'

// Copia de components/productividad/graficas.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/manufactura/productividad.md.
import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2, X } from 'lucide-react'
import {
    ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList, ReferenceLine, LineChart, Line, ComposedChart, Legend
} from 'recharts'
import { COLOR_FAMILIA, FAMILIAS, NOMBRE_FAMILIA, type Familia } from '@/lib/manufactura/app/productividad/calculo'

// Gráficas de Productividad (estilo FIRPLAK: valor encima, meta verde punteada, semáforo, ejes 11 px)

export const COLOR_META = '#3b8f50'
export const NAVY = '#324354'
export const SAGE = '#7B8E90'
export const semaforo = (v: number | null | undefined, meta: number) =>
    v == null ? '#cbd5e1' : v >= meta ? '#59a96a' : v >= meta - 0.1 ? '#deb841' : '#d14747'
export const pct = (v: number | null | undefined, dec = 1) => (v == null ? '—' : `${(v * 100).toLocaleString('es-CO', { maximumFractionDigits: dec, minimumFractionDigits: dec })} %`)
export const numero = (v: number | null | undefined, dec = 0) => (v == null ? '—' : v.toLocaleString('es-CO', { maximumFractionDigits: dec, minimumFractionDigits: dec }))

const EJE = { fontSize: 13, fill: SAGE }
const tooltipCaja = 'bg-white border border-slate-200 rounded-xl shadow-md p-2.5 text-[11px] min-w-[150px]'

export function Recuadro({ titulo, children, alto = 300, derecha, subtitulo }: { titulo: string; children: React.ReactNode; alto?: number | string; derecha?: React.ReactNode; subtitulo?: React.ReactNode }) {
    const [full, setFull] = useState(false)
    useEffect(() => {
        if (!full) return
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
        document.addEventListener('keydown', esc)
        return () => document.removeEventListener('keydown', esc)
    }, [full])
    const botonFull = (
        <button type="button" onClick={() => setFull(f => !f)} title={full ? 'Salir de pantalla completa' : 'Ampliar a pantalla completa'}
            aria-label={full ? 'Salir de pantalla completa' : 'Ampliar a pantalla completa'}
            className="shrink-0 p-1 rounded-md text-slate-400 hover:text-[#324354] hover:bg-slate-100">
            {full ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
    )
    return (
        <div className="bg-white rounded-xl p-3 shadow-xs border border-slate-200 min-w-0">
            <div className="flex items-start justify-between gap-2 mb-1">
                <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-[#324354] leading-tight">{titulo}</h3>
                    {subtitulo && <div className="mt-0.5">{subtitulo}</div>}
                </div>
                <div className="flex items-center gap-1 shrink-0">{derecha}{botonFull}</div>
            </div>
            <div style={{ height: alto }}>{children}</div>
            {full && createPortal(
                <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5" onMouseDown={e => { if (e.target === e.currentTarget) setFull(false) }}>
                    <div className="bg-white rounded-2xl border-2 border-[#324354] shadow-2xl w-full max-w-[1600px] h-[94vh] flex flex-col p-3 sm:p-4">
                        <div className="flex items-start justify-between gap-2 mb-2 shrink-0">
                            <div className="min-w-0">
                                <h3 className="text-base sm:text-lg font-black text-[#324354] leading-tight">{titulo}</h3>
                                {subtitulo && <div className="mt-0.5">{subtitulo}</div>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {derecha}
                                <button type="button" onClick={() => setFull(false)} title="Cerrar (Esc)" aria-label="Cerrar"
                                    className="p-1.5 rounded-md text-slate-500 hover:text-[#324354] hover:bg-slate-100 border border-slate-300">
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 min-h-0">{children}</div>
                    </div>
                </div>, (typeof document !== 'undefined' && (document.fullscreenElement as HTMLElement)) || document.body)}
        </div>
    )
}

export function SinDatos({ texto = 'Sin datos para los filtros elegidos' }: { texto?: string }) {
    return <div className="h-full flex items-center justify-center text-xs font-bold italic text-slate-400">{texto}</div>
}

/** Barras de porcentaje (por mes, planta…) coloreadas con el semáforo y línea de meta. */
// Tick del eje Y de productividad: solo 0 %, 60 %, 80 % y 90 %, todos en gris y sin negrilla.
function TickMeta({ x, y, payload }: { x?: number; y?: number; payload?: { value: number } }) {
    const v = payload?.value ?? 0
    return <text x={x} y={y} dy={4} textAnchor="end" fill="#64748b" style={{ fontSize: 13, fontWeight: 400 }}>{`${Math.round(v * 100)}%`}</text>
}

export function BarrasPct({ datos, meta, onClick, seleccion }: { datos: { key: string; label: string; valor: number | null; titulo?: string }[]; meta: number; onClick?: (k: string) => void; seleccion?: string | null }) {
    if (!datos.length) return <SinDatos />
    const max = Math.max(1, ...datos.map(d => d.valor ?? 0)) * 1.12
    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={EJE} interval={0} angle={datos.length > 16 ? -25 : 0} textAnchor={datos.length > 16 ? "end" : "middle"} height={datos.length > 16 ? 46 : 24} />
                {/* Eje Y solo con 0 %, 80 % (ámbar) y 90 % (verde = objetivo) */}
                <YAxis ticks={[0, 0.6, 0.8, meta]} domain={[0, max]} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} width={48} tick={<TickMeta />} />
                <Tooltip cursor={{ fill: '#F6F3EE' }} content={({ active, payload }) => active && payload?.length ? (
                    <div className={tooltipCaja}><p className="font-black text-slate-800 capitalize">{(payload[0].payload as { titulo?: string; label: string }).titulo || (payload[0].payload as { label: string }).label}</p><p className="font-black" style={{ color: semaforo(payload[0].value as number, meta) }}>{pct(payload[0].value as number)}</p><p className="text-slate-500">Objetivo {pct(meta, 0)}</p></div>
                ) : null} />
                <ReferenceLine y={meta} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} />
                <Bar dataKey="valor" radius={[4, 4, 0, 0]} onClick={(d: unknown) => { const k = (d as { key?: string })?.key ?? (d as { payload?: { key?: string } })?.payload?.key; if (k) onClick?.(k) }} cursor={onClick ? 'pointer' : undefined}>
                    {datos.map(d => <Cell key={d.key} fill={semaforo(d.valor, meta)} fillOpacity={seleccion && seleccion !== d.key ? 0.3 : 1} />)}
                    {/* Etiqueta siempre dentro del tope de la barra, en oscuro (hace más contraste sobre el dorado). */}
                    <LabelList dataKey="valor" content={(p => {
                        const { x, y, width = 0, value } = p as { x?: number; y?: number; width?: number; value?: number | string }
                        const v = typeof value === 'number' ? value : NaN
                        if (!Number.isFinite(v) || x == null || y == null) return null
                        return <text x={x + width / 2} y={y + 16} textAnchor="middle" style={{ fontSize: 13, fontWeight: 800 }} fill="#324354">{(v * 100).toFixed(1)}</text>
                    })} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    )
}

/** Línea de porcentaje (seguimiento diario o semanal) con meta. */
export function LineaPct({ datos, meta, onClick, seleccion }: { datos: { key: string; label: string; valor: number | null }[]; meta: number; onClick?: (k: string) => void; seleccion?: string | null }) {
    if (!datos.length) return <SinDatos />
    const muchos = datos.length > 20
    return (
        <ResponsiveContainer width="100%" height="100%">
            <LineChart data={datos} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}
                onClick={s => { const k = (s as unknown as { activePayload?: { payload?: { key?: string } }[] })?.activePayload?.[0]?.payload?.key; if (k) onClick?.(k) }}
                style={onClick ? { cursor: 'pointer' } : undefined}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={EJE} interval={muchos ? 'preserveStartEnd' : 0} minTickGap={8} />
                <YAxis ticks={[0, 0.6, 0.8, meta]} domain={[0, (max: number) => Math.max(1.1, max * 1.08)]} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} width={48} tick={<TickMeta />} />
                <Tooltip content={({ active, payload }) => active && payload?.length ? (
                    <div className={tooltipCaja}><p className="font-black text-slate-800">{(payload[0].payload as { titulo?: string; label: string }).titulo || (payload[0].payload as { label: string }).label}</p><p className="font-black" style={{ color: semaforo(payload[0].value as number, meta) }}>{pct(payload[0].value as number)}</p></div>
                ) : null} />
                <ReferenceLine y={meta} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} />
                <Line type="monotone" dataKey="valor" stroke={NAVY} strokeWidth={2.5} connectNulls dot={({ cx, cy, payload }: { cx?: number; cy?: number; payload?: { valor: number | null; key: string } }) => {
                    if (cx == null || cy == null || payload?.valor == null) return <g key={payload?.key} />
                    const sel = seleccion != null && payload.key === seleccion
                    return <circle key={payload.key} cx={cx} cy={cy} r={sel ? 6 : 3.5} fill={semaforo(payload.valor, meta)} stroke={sel ? '#324354' : '#fff'} strokeWidth={sel ? 2 : 1} />
                }}>
                    {!muchos && <LabelList dataKey="valor" position="top" formatter={(v: unknown) => (typeof v === 'number' ? `${Math.round(v * 100)}` : '')} style={{ fontSize: 13, fontWeight: 800, fill: '#1f2a35' }} />}
                </Line>
            </LineChart>
        </ResponsiveContainer>
    )
}

/** Pérdidas por familia apiladas con la línea del total (como "Pérdidas por familia Mes"). */
export function PerdidasApiladas({ datos, objetivo, onClick, seleccion }: { datos: ({ key: string; label: string; total: number | null } & Partial<Record<Familia, number>>)[]; objetivo: number; onClick?: (k: string) => void; seleccion?: string | null }) {
    if (!datos.length) return <SinDatos />
    return (
        <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={datos} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={EJE} interval={0} angle={datos.length > 16 ? -25 : 0} textAnchor={datos.length > 16 ? "end" : "middle"} height={datos.length > 16 ? 46 : 24} />
                <YAxis tick={EJE} tickFormatter={v => `${Math.round(v * 100)}%`} width={40} />
                <Tooltip content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const d = payload[0].payload as Record<string, number | string>
                    return <div className={tooltipCaja}><p className="font-black text-slate-800 capitalize mb-1">{String(d.titulo || d.label)}</p>
                        {FAMILIAS.map(f => <p key={f} className="flex justify-between gap-3"><span style={{ color: COLOR_FAMILIA[f] === '#f2e394' ? '#9a8a20' : COLOR_FAMILIA[f] }} className="font-bold">{NOMBRE_FAMILIA[f]}</span><span className="font-black">{pct(d[f] as number)}</span></p>)}
                        <p className="flex justify-between gap-3 border-t mt-1 pt-1"><span className="font-bold">Total</span><span className="font-black">{pct(d.total as number)}</span></p></div>
                }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                <ReferenceLine y={objetivo} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} label={{ value: `Objetivo ${Math.round(objetivo * 100)}%`, position: 'insideTopLeft', fill: COLOR_META, fontSize: 10, fontWeight: 700 }} />
                {(['AVERIA', 'EXPLOTACION', 'INDUCIDO', 'FUNCIONAL'] as Familia[]).map(f => (
                    <Bar key={f} dataKey={f} name={NOMBRE_FAMILIA[f]} stackId="p" fill={COLOR_FAMILIA[f]} cursor={onClick ? "pointer" : undefined}
                        onClick={(d: unknown) => { const k = (d as { key?: string })?.key ?? (d as { payload?: { key?: string } })?.payload?.key; if (k) onClick?.(k) }}>
                        {datos.map(d => <Cell key={d.key} fill={COLOR_FAMILIA[f]} fillOpacity={seleccion && seleccion !== d.key ? 0.3 : 1} />)}
                        <LabelList dataKey={f} position="center" formatter={(v: unknown) => (typeof v === 'number' && v >= 0.02 ? `${Math.round(v * 100)}%` : '')} style={{ fontSize: 11, fontWeight: 700, fill: '#1f2a35' }} />
                    </Bar>
                ))}
                <Line type="linear" dataKey="total" name="Total pérdidas" stroke="#1f2a35" strokeWidth={2} dot={{ r: 3, fill: '#1f2a35' }}>
                    <LabelList dataKey="total" position="top" formatter={(v: unknown) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '')} style={{ fontSize: 13, fontWeight: 800, fill: '#1f2a35' }} />
                </Line>
            </ComposedChart>
        </ResponsiveContainer>
    )
}

/** Barras de un valor real con línea del objetivo (piezas, kilos, PHH promedio por mes). */
export function RealVsObjetivo({ datos, nombreReal, nombreObj, dec = 0, sufijo = '', onClick, seleccion, color = NAVY }: { datos: { key: string; label: string; real: number | null; objetivo: number | null }[]; nombreReal: string; nombreObj: string; dec?: number; sufijo?: string; onClick?: (k: string) => void; seleccion?: string | null; color?: string }) {
    if (!datos.length) return <SinDatos />
    const f = (v: unknown) => (typeof v === 'number' ? `${numero(v, dec)}${sufijo}` : '')
    return (
        <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={datos} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={EJE} interval={0} angle={datos.length > 16 ? -25 : 0} textAnchor={datos.length > 16 ? "end" : "middle"} height={datos.length > 16 ? 46 : 24} />
                <YAxis tick={EJE} width={46} tickFormatter={v => numero(v, dec > 1 ? 1 : 0)} />
                <Tooltip formatter={(v: unknown, n: unknown) => [f(v), String(n)]} contentStyle={{ fontSize: 11, borderRadius: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                <Bar dataKey="real" name={nombreReal} fill={color} radius={[4, 4, 0, 0]} onClick={(d: unknown) => { const k = (d as { key?: string; payload?: { key?: string } })?.key ?? (d as { payload?: { key?: string } })?.payload?.key; if (k) onClick?.(k) }} cursor={onClick ? 'pointer' : undefined}>
                    {datos.map(d => <Cell key={d.key} fill={color} fillOpacity={seleccion && seleccion !== d.key ? 0.3 : 1} />)}
                    <LabelList dataKey="real" position="top" formatter={f} style={{ fontSize: 10, fontWeight: 700, fill: '#1f2a35' }} />
                </Bar>
                {nombreObj && <Line type="monotone" dataKey="objetivo" name={nombreObj} stroke={COLOR_META} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3, fill: COLOR_META }} />}
            </ComposedChart>
        </ResponsiveContainer>
    )
}

/** Barras horizontales (modo de pérdida, equipos, causas): horas o minutos. */
export function BarrasH({ datos, unidad, color = NAVY, onClick, seleccion, ancho = 170 }: { datos: { key: string; valor: number }[]; unidad: string; color?: string; onClick?: (k: string) => void; seleccion?: string | null; ancho?: number }) {
    if (!datos.length) return <SinDatos />
    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis type="number" tick={EJE} hide />
                <YAxis type="category" dataKey="key" tick={{ ...EJE, fill: '#334155' }} width={ancho} interval={0} tickFormatter={(v: string) => { const n = Math.round(ancho / 6.5); return v.length > n ? `${v.slice(0, n - 1)}…` : v }} />
                <Tooltip cursor={{ fill: '#F6F3EE' }} formatter={(v: unknown) => [`${numero(v as number, 1)} ${unidad}`, '']} contentStyle={{ fontSize: 11, borderRadius: 12 }} />
                <Bar dataKey="valor" radius={[0, 4, 4, 0]} onClick={(d: unknown) => { const k = (d as { key?: string })?.key; if (k) onClick?.(k) }} cursor={onClick ? 'pointer' : undefined}>
                    {datos.map(d => <Cell key={d.key} fill={color} fillOpacity={seleccion && seleccion !== d.key ? 0.3 : 1} />)}
                    <LabelList dataKey="valor" position="right" formatter={(v: unknown) => (typeof v === 'number' ? numero(v, 1) : '')} style={{ fontSize: 10, fontWeight: 700, fill: '#1f2a35' }} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    )
}

/** Columnas simples (horas por planta o por área). */
export function Columnas({ datos, unidad, color = NAVY, onClick, seleccion }: { datos: { key: string; valor: number }[]; unidad: string; color?: string; onClick?: (k: string) => void; seleccion?: string | null }) {
    if (!datos.length) return <SinDatos />
    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="key" tick={EJE} interval={0} angle={datos.length > 6 ? -25 : 0} textAnchor={datos.length > 6 ? 'end' : 'middle'} height={datos.length > 6 ? 56 : 24} />
                <YAxis tick={EJE} width={46} />
                <Tooltip cursor={{ fill: '#F6F3EE' }} formatter={(v: unknown) => [`${numero(v as number, 1)} ${unidad}`, '']} contentStyle={{ fontSize: 11, borderRadius: 12 }} />
                <Bar dataKey="valor" radius={[4, 4, 0, 0]} onClick={(d: unknown) => { const k = (d as { key?: string })?.key; if (k) onClick?.(k) }} cursor={onClick ? 'pointer' : undefined}>
                    {datos.map(d => <Cell key={d.key} fill={color} fillOpacity={seleccion && seleccion !== d.key ? 0.3 : 1} />)}
                    <LabelList dataKey="valor" position="top" formatter={(v: unknown) => (typeof v === 'number' ? numero(v, 1) : '')} style={{ fontSize: 10, fontWeight: 700, fill: '#1f2a35' }} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    )
}

export function Tarjeta({ titulo, valor, detalle, color, destacada, grande }: { titulo: string; valor: string; detalle?: string; color?: string; destacada?: boolean; grande?: boolean }) {
    return (
        <div className={`rounded-xl border shadow-2xs min-w-0 ${grande ? 'px-4 py-9' : 'px-2.5 py-1.5'} ${destacada ? 'bg-[#324354] border-[#324354]' : 'bg-white border-slate-200'}`}>
            <div className={`text-[10px] font-black uppercase truncate ${destacada ? 'text-white/70' : 'text-slate-500'}`} title={titulo}>{titulo}</div>
            <div className={`flex items-baseline justify-between gap-2 ${grande ? 'mt-2.5' : ''}`}>
                <span className={`font-black leading-tight ${grande ? 'text-3xl sm:text-4xl' : 'text-lg sm:text-2xl'}`} style={{ color: destacada ? '#FBFBF8' : color || NAVY }}>{valor}</span>
                {detalle && <span className={`text-[9px] font-bold whitespace-nowrap ${destacada ? 'text-white/70' : 'text-slate-400'}`}>{detalle}</span>}
            </div>
        </div>
    )
}
