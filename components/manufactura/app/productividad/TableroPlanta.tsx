'use client'

// Copia de components/productividad/TableroPlanta.tsx de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import React, { useEffect, useMemo, useState } from 'react'
import { Loader2, Trophy } from 'lucide-react'
import { ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend, LabelList } from 'recharts'
import { semanaIso } from '@/components/manufactura/app/calidad/FiltroPbi'
import {
    COLOR_FAMILIA, FAMILIAS, NOMBRE_FAMILIA, NOMBRE_PLANTA_PROD, PLANTAS_PROD, perdidasPlanta, prodPlanta, promedio,
    type DiaPlanta, type Familia, type ParametrosProd, type Paro, type PlantaProd
} from '@/lib/manufactura/app/productividad/calculo'
import { cargarDias, cargarParos } from '@/lib/manufactura/app/productividad/datos'
import { BarrasH, BarrasPct, PerdidasApiladas, RealVsObjetivo, Recuadro, SinDatos, numero, pct, semaforo } from './graficas'

// Tablero de Control → Productividad → Por planta. Reemplaza el Power BI "Productividad Mármol Sintético 1"
// (indicadores, piezas y kilos por día, productividad diaria, pérdidas, paros reflejados y reales, uso de máquina y récords)
// con los datos de Supabase (prod_dia_planta y prod_paros).

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export interface PeriodoPlanta { anios: number[]; meses: number[]; semanas: string[]; dias: string[] }
const enPeriodo = (f: string, p: PeriodoPlanta) =>
    (!p.anios.length || p.anios.includes(Number(f.slice(0, 4)))) && (!p.meses.length || p.meses.includes(Number(f.slice(5, 7)))) &&
    (!p.semanas.length || p.semanas.includes(semanaIso(f).clave)) && (!p.dias.length || p.dias.includes(f))

const det = (d: DiaPlanta, k: string) => { const x = (d.detalle || {})[k]; const v = Number(x); return x == null || x === '' || !isFinite(v) ? null : v }
const suma = (v: (number | null | undefined)[]) => v.reduce<number>((s, x) => s + (typeof x === 'number' && isFinite(x) ? x : 0), 0)
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`
const fechaLarga = (f: string) => f.split('-').reverse().join('/')


type TipoParo = 'REFLEJADO' | 'REAL' | 'TODOS'

/** Serie por día (hasta 45 días) o por mes (promedio por día, o suma). */
function agrupador(lista: DiaPlanta[], variosAnios: boolean) {
    const porDia = new Set(lista.map(d => d.fecha)).size <= 45
    const clave = (f: string) => (porDia ? f : f.slice(0, 7))
    // Un solo mes: la columna dice solo el día ("10"); varios meses: "10/12"
    const unMes = new Set(lista.map(d => d.fecha.slice(0, 7))).size === 1
    const etiqueta = (k: string) => porDia ? (unMes ? String(Number(k.slice(8, 10))) : fechaCorta(k)) : `${MESES[Number(k.slice(5, 7)) - 1].slice(0, 3)}${variosAnios ? ` ${k.slice(2, 4)}` : ''}`
    const titulo = (k: string) => porDia ? fechaLarga(k) : `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`
    const claves = [...new Set(lista.map(d => clave(d.fecha)))].sort()
    const serie = (valor: (d: DiaPlanta) => number | null | undefined, modo: 'prom' | 'suma' = 'prom') => claves.map(k => {
        const v = lista.filter(d => clave(d.fecha) === k).map(valor)
        return { key: k, label: etiqueta(k), titulo: titulo(k), valor: modo === 'suma' ? suma(v) : promedio(v) }
    })
    return { porDia, clave, etiqueta, titulo, claves, serie }
}

/** Columnas apiladas por tipo (FV: sencillas, hidros y multis) con el total encima. */
function Apiladas({ datos, series }: { datos: Record<string, string | number | null>[]; series: { k: string; nombre: string; color: string }[] }) {
    if (!datos.length) return <SinDatos />
    const conTotal = datos.map(d => ({ ...d, total: suma(series.map(s => d[s.k] as number | null)) }))
    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={conTotal} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#7B8E90' }} interval={0} angle={datos.length > 8 ? -25 : 0} textAnchor={datos.length > 8 ? 'end' : 'middle'} height={datos.length > 8 ? 46 : 24} />
                <YAxis tick={{ fontSize: 11, fill: '#7B8E90' }} width={36} />
                <Tooltip formatter={(v: unknown, n: unknown) => [numero(v as number, 1), String(n)]} contentStyle={{ fontSize: 11, borderRadius: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                {series.map((s, i) => (
                    <Bar key={s.k} dataKey={s.k} name={s.nombre} stackId="t" fill={s.color}>
                        {i === series.length - 1 && <LabelList dataKey="total" position="top" formatter={(v: unknown) => (typeof v === 'number' && v > 0 ? numero(v, 1) : '')} style={{ fontSize: 10, fontWeight: 700, fill: '#1f2a35' }} />}
                    </Bar>
                ))}
            </BarChart>
        </ResponsiveContainer>
    )
}

function Selector<T extends string>({ opciones, valor, onChange }: { opciones: { id: T; label: string }[]; valor: T; onChange: (v: T) => void }) {
    return (
        <div className="flex -space-x-px">
            {opciones.map(o => (
                <button key={o.id} type="button" onClick={() => onChange(o.id)}
                    className={`h-6 px-2 text-[10px] font-black border first:rounded-l last:rounded-r ${valor === o.id ? 'bg-[#324354] text-white border-[#324354]' : 'bg-white text-[#254153] border-gray-300 hover:bg-slate-50'}`}>{o.label}</button>
            ))}
        </div>
    )
}

/** Paros al lado de la productividad: con un día (o mes) elegido, cada paro; sin elegir, las causas principales del periodo. */
function ParosDelDia({ paros, lista, tipo, onTipo, titulo, porDia }: { paros: Paro[] | null; lista: Paro[]; tipo: TipoParo; onTipo: (t: TipoParo) => void; titulo: string | null; porDia: boolean }) {
    const total = suma(lista.map(p => p.minutos)) || 0
    // Con día elegido se ve cada paro; si no, se agrupan por causa
    const filas = useMemo(() => {
        if (titulo) return [...lista].sort((a, b) => (Number(b.minutos) || 0) - (Number(a.minutos) || 0)).map((p, i) => ({ k: String(p.id ?? i), desc: p.descripcion || 'Sin descripción', min: Number(p.minutos) || 0, familia: (p.familia || '').toUpperCase(), proceso: p.proceso, tipo: (p.tipo || '').toUpperCase(), dias: 0 }))
        const m = new Map<string, { desc: string; min: number; familia: string; proceso: string | null; tipo: string; fechas: Set<string> }>()
        for (const p of lista) {
            const k = (p.descripcion || 'Sin descripción').trim().toUpperCase()
            const x = m.get(k) || { desc: p.descripcion || 'Sin descripción', min: 0, familia: (p.familia || '').toUpperCase(), proceso: p.proceso, tipo: (p.tipo || '').toUpperCase(), fechas: new Set<string>() }
            x.min += Number(p.minutos) || 0; x.fechas.add(p.fecha); m.set(k, x)
        }
        return [...m.entries()].map(([k, x]) => ({ k, desc: x.desc, min: x.min, familia: x.familia, proceso: x.proceso, tipo: x.tipo, dias: x.fechas.size })).sort((a, b) => b.min - a.min).slice(0, 12)
    }, [lista, titulo])
    const max = Math.max(1, ...filas.map(f => f.min))
    return (
        <div className="bg-white rounded-xl p-3 shadow-xs border border-slate-200 min-w-0 flex flex-col" style={{ height: 260 + 40 }}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <h3 className="text-xs sm:text-sm font-black text-[#324354]">
                    Paros {tipo === 'REFLEJADO' ? 'reflejados' : tipo === 'REAL' ? 'reales' : ''} {titulo ? `· ${titulo}` : '· causas principales'} <span className="text-slate-500">· {numero(total)} min</span>
                </h3>
                <Selector<TipoParo> valor={tipo} onChange={onTipo} opciones={[{ id: 'REFLEJADO', label: 'Reflejados' }, { id: 'REAL', label: 'Reales' }, { id: 'TODOS', label: 'Todos' }]} />
            </div>
            {!titulo && <p className="text-[10px] font-bold text-slate-400 mb-1">Toque {porDia ? 'un día' : 'un mes'} en la gráfica para ver sus paros.</p>}
            <div className="flex-1 overflow-y-auto pr-1">
                {!paros ? <div className="h-full flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
                    : !filas.length ? <SinDatos texto={titulo ? 'Sin paros registrados ese día' : 'Sin paros en el periodo'} />
                    : filas.map(f => (
                        <div key={f.k} className="flex items-start gap-2 py-1.5 border-b border-slate-100 last:border-0">
                            <span className="w-14 shrink-0 text-right text-[13px] font-black text-[#324354] leading-tight">{numero(f.min)}<span className="text-[9px] font-bold text-slate-500"> min</span></span>
                            <div className="min-w-0 flex-1">
                                <span className="block text-[11.5px] font-semibold text-slate-700 leading-snug">{f.desc}</span>
                                {/* Barra proporcional a los minutos, del color de la familia */}
                                <div className="h-1 mt-1 rounded-full bg-slate-100">
                                    <div className="h-1 rounded-full" style={{ width: `${Math.max(3, (f.min / max) * 100)}%`, background: COLOR_FAMILIA[f.familia as Familia] || '#7B8E90' }} />
                                </div>
                                {(f.familia || f.proceso || (tipo === 'TODOS' && f.tipo) || (!titulo && f.dias > 0)) && (
                                    <span className="flex flex-wrap items-center gap-x-2 mt-0.5 text-[9.5px] font-bold text-slate-500">
                                        {f.familia && <span>{NOMBRE_FAMILIA[f.familia as Familia] || f.familia}</span>}
                                        {f.proceso && <span>{f.proceso}</span>}
                                        {tipo === 'TODOS' && f.tipo && <span className={f.tipo === 'REAL' ? 'text-[#b8423e]' : 'text-[#324354]'}>{f.tipo === 'REAL' ? 'Real' : 'Reflejado'}</span>}
                                        {!titulo && f.dias > 0 && <span>{f.dias} día(s)</span>}
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}
            </div>
        </div>
    )
}

/** Indicador compacto de la franja superior (como la fila de indicadores del Power BI). */
function Kpi({ titulo, valor, detalle, color, destacado }: { titulo: string; valor: string; detalle?: string; color?: string; destacado?: boolean }) {
    return (
        <div className={`px-2 py-1 rounded-lg border min-w-0 ${destacado ? 'bg-[#324354] border-[#324354]' : 'bg-white border-slate-200'}`} title={detalle ? `${titulo} · ${detalle}` : titulo}>
            <span className={`block text-[9px] font-black uppercase truncate ${destacado ? 'text-white/70' : 'text-slate-500'}`}>{titulo}</span>
            <span className="block text-lg font-black leading-tight truncate" style={{ color: destacado ? '#FBFBF8' : color || '#324354' }}>{valor}</span>
            <span className={`block text-[9px] font-bold truncate h-3 ${destacado ? 'text-white/60' : 'text-slate-400'}`}>{detalle || ''}</span>
        </div>
    )
}

export default function TableroPlanta({ params, periodo, variosAnios, version }: { params: ParametrosProd; periodo: PeriodoPlanta; variosAnios: boolean; version: number }) {
    const [planta, setPlanta] = useState<PlantaProd>('MS')
    const [dias, setDias] = useState<DiaPlanta[] | null>(null)
    const [paros, setParos] = useState<Paro[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [tipo, setTipo] = useState<TipoParo>('REFLEJADO')
    const [familia, setFamilia] = useState<Familia | 'TODAS'>('TODAS')
    const [modoSel, setModoSel] = useState<string | null>(null)
    const [agrupacion, setAgrupacion] = useState<'modo' | 'proceso' | 'equipo'>('modo')
    // Tipo de semana (como el filtro del Power BI): L-V sin sábados, L-S todos los días laborados
    const [semana, setSemana] = useState<'LV' | 'LS'>('LV')
    const diaValido = (f: string) => semana === 'LS' || new Date(`${f}T12:00:00`).getDay() !== 6
    // Columna elegida (día o mes): vale solo para la planta y los filtros con que se eligió
    const contexto = `${planta}|${semana}|${JSON.stringify(periodo)}`
    const [eleccion, setEleccion] = useState<{ contexto: string; clave: string } | null>(null)
    const sel = eleccion?.contexto === contexto ? eleccion.clave : null
    const elegir = (k: string) => setEleccion(e => (e?.contexto === contexto && e.clave === k ? null : { contexto, clave: k }))

    useEffect(() => {
        let vivo = true
        setDias(null); setError(null)
        cargarDias({ plantas: [planta], conDetalle: true }).then(d => vivo && setDias(d)).catch(e => vivo && setError(e instanceof Error ? e.message : String(e)))
        return () => { vivo = false }
    }, [planta, version])

    const meta = params.objetivo_productividad
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const lista = useMemo(() => (dias || []).filter(d => enPeriodo(d.fecha, periodo) && diaValido(d.fecha)), [dias, periodo, semana])
    const desde = lista[0]?.fecha, hasta = lista[lista.length - 1]?.fecha

    // Paros de la planta en el rango del periodo
    useEffect(() => {
        if (!desde || !hasta) { setParos([]); return }
        let vivo = true
        setParos(null)
        cargarParos({ desde, hasta }).then(p => vivo && setParos(p.filter(x => (x.planta || '').toUpperCase() === planta))).catch(e => vivo && setError(e instanceof Error ? e.message : String(e)))
        return () => { vivo = false }
    }, [planta, desde, hasta, version])

    const g = useMemo(() => agrupador(lista, variosAnios), [lista, variosAnios])
    const esMs = planta === 'MS'
    const esFv = planta === 'FV'

    // Lo que muestran los indicadores y los paros: todo el periodo o la columna elegida
    const vista = sel ? lista.filter(d => g.clave(d.fecha) === sel) : lista
    const prom = (v: (d: DiaPlanta) => number | null | undefined) => promedio(vista.map(v))
    const sumaV = (v: (d: DiaPlanta) => number | null | undefined) => suma(vista.map(v))

    // Récords de toda la historia de la planta
    const records = useMemo(() => {
        const todos = dias || []
        const mejor = (v: (d: DiaPlanta) => number | null) => todos.reduce<{ valor: number; fecha: string } | null>((m, d) => { const x = v(d); return x != null && (!m || x > m.valor) ? { valor: x, fecha: d.fecha } : m }, null)
        return [
            { titulo: esFv ? 'Acabado (conv.)' : 'Acabado', r: mejor(d => d.real_piezas), dec: 0 },
            ...(esFv ? [{ titulo: 'Pintura (conv.)', r: mejor(d => det(d, 'real_pintura_conversion')), dec: 0 }] : []),
            ...(esMs ? [
                { titulo: 'ADM', r: mejor(d => det(d, 'adm')), dec: 0 },
                { titulo: 'CNC', r: mejor(d => det(d, 'cnc_pulido')), dec: 0 },
                { titulo: 'Mesones', r: mejor(d => det(d, 'mesones')), dec: 0 },
                { titulo: 'Kilogramos', r: mejor(d => d.kg_real), dec: 0 },
            ] : []),
            { titulo: 'PHH', r: mejor(d => d.real_phh), dec: 2 },
        ]
    }, [dias, esMs, esFv])

    // Paros: periodo (o columna elegida), tipo, familia y modo
    const enVista = (f: string) => diaValido(f) && (!sel || (g.porDia ? f === sel : f.startsWith(sel)))
    const parosTipo = (paros || []).filter(p => enVista(p.fecha) && (tipo === 'TODOS' || (p.tipo || '').toUpperCase() === tipo) && (familia === 'TODAS' || (p.familia || '').toUpperCase() === familia))
    const agrupar = (arr: Paro[], campo: (p: Paro) => string | null, top = 0) => {
        const m = new Map<string, number>()
        for (const p of arr) { const k = (campo(p) || 'SIN CLASIFICAR').trim().toUpperCase(); m.set(k, (m.get(k) || 0) + (Number(p.minutos) || 0)) }
        const r = [...m.entries()].map(([key, valor]) => ({ key, valor })).sort((a, b) => b.valor - a.valor)
        return top ? r.slice(0, top) : r
    }
    const parosVista = (paros || []).filter(p => enVista(p.fecha) && (tipo === 'TODOS' || (p.tipo || '').toUpperCase() === tipo))
    const porModo = agrupar(parosTipo, p => p.modo_perdida)
    const parosModo = modoSel ? parosTipo.filter(p => (p.modo_perdida || 'SIN CLASIFICAR').trim().toUpperCase() === modoSel) : parosTipo
    const minutosParos = suma(parosModo.map(p => p.minutos))

    const realObj = (real: (d: DiaPlanta) => number | null, obj: (d: DiaPlanta) => number | null) => {
        const o = new Map(g.serie(obj).map(x => [x.key, x.valor]))
        return g.serie(real).map(x => ({ key: x.key, label: x.label, real: x.valor, objetivo: o.get(x.key) ?? null }))
    }
    const perdidas = g.claves.map(k => {
        const del = lista.filter(d => g.clave(d.fecha) === k).map(perdidasPlanta).filter(Boolean) as Record<Familia, number>[]
        const r: Record<string, number | string | null> = { key: k, label: g.etiqueta(k), titulo: g.titulo(k) }
        FAMILIAS.forEach(f => { r[f] = promedio(del.map(x => x[f])) })
        r.total = promedio(del.map(x => FAMILIAS.reduce((s, f) => s + x[f], 0)))
        return r
    }) as ({ key: string; label: string; total: number | null } & Partial<Record<Familia, number>>)[]
    const perdTotal = promedio(vista.map(d => { const p = perdidasPlanta(d); return p ? FAMILIAS.reduce((s, f) => s + p[f], 0) : null }))

    const totPiezas = sumaV(d => d.real_piezas), totKg = sumaV(d => d.kg_real), totAdm = sumaV(d => det(d, 'adm'))
    const gran = g.porDia ? 'día' : 'mes (promedio día)'
    const clic = { onClick: elegir, seleccion: sel }
    const enKg = esMs && vista.some(d => d.fecha >= params.inicio_ms_kg)

    return (
        <div className="space-y-2.5">
            {/* Encabezado fijo al bajar: planta, lo que se está viendo e indicadores (debajo del banner y las pestañas) */}
            <div className="sticky top-[88px] z-20 bg-white -mx-1 px-1 pt-1 pb-2 border-b border-slate-100 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                    {PLANTAS_PROD.map(p => (
                        <button key={p} onClick={() => { setPlanta(p); setModoSel(null) }} title={NOMBRE_PLANTA_PROD[p]}
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-black ${planta === p ? 'bg-[#324354] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{p} <span className="font-semibold hidden md:inline">· {NOMBRE_PLANTA_PROD[p]}</span></button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span title="L-V: lunes a viernes (sin sábados) · L-S: lunes a sábado"><Selector<'LV' | 'LS'> valor={semana} onChange={setSemana} opciones={[{ id: 'LV', label: 'L-V' }, { id: 'LS', label: 'L-S' }]} /></span>
                </div>
            </div>
                    {/* 1. Indicadores en una franja (promedio por día de lo que se está viendo) */}
                    {dias && lista.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-12 gap-1.5">
                        <Kpi destacado titulo={esMs ? "Productividad KG" : "Productividad"} valor={pct(prom(d => prodPlanta(d, params)), 0)} detalle={`meta ${pct(meta, 0)}`} />
                        <Kpi titulo={esFv ? 'Acabado (conv.)' : 'Piezas'} valor={numero(prom(d => d.real_piezas), esFv ? 1 : 0)} detalle={`obj. ${numero(prom(d => d.obj_piezas))}`} />
                        {esFv && <Kpi titulo="Pintura (conv.)" valor={numero(prom(d => det(d, 'real_pintura_conversion')), 1)} detalle={`obj. ${numero(prom(d => d.obj_piezas))}`} />}
                        {esFv && <Kpi titulo="Sencillas" valor={numero(prom(d => det(d, 'real_acabado_sencillas')), 1)} detalle="acabado" />}
                        {esFv && <Kpi titulo="Hidros" valor={numero(prom(d => det(d, 'real_acabado_hidros')), 1)} detalle="acabado" />}
                        {esFv && <Kpi titulo="Multis" valor={numero(prom(d => det(d, 'real_acabado_multis')), 1)} detalle="acabado" />}
                        {esMs && <Kpi titulo="Kg" valor={numero(prom(d => d.kg_real))} detalle={`obj. ${numero(prom(d => d.kg_objetivo))}`} />}
                        {esMs && <Kpi titulo="Kg / pieza" valor={numero(totPiezas ? totKg / totPiezas : null, 1)} />}
                        {esMs && <Kpi titulo="% ADM" valor={pct(totPiezas ? totAdm / totPiezas : null, 0)} detalle="ADM ÷ acabado" />}
                        {esMs && <Kpi titulo="Mesones" valor={numero(sumaV(d => det(d, 'mesones')))} detalle={`prom. ${numero(prom(d => det(d, 'mesones')), 0)} / día · incluye mesas y barras`} />}
                        <Kpi titulo="PHH" valor={numero(prom(d => d.real_phh), 2)} detalle={`obj. ${numero(prom(d => d.obj_phh), 2)}`} />
                        {esMs && <Kpi titulo="KG/HH" valor={numero(prom(d => d.kghh_real), 2)} detalle={`obj. ${numero(prom(d => d.kghh_objetivo), 1)}`} />}
                        <Kpi titulo="Prod. piezas" valor={pct(prom(d => d.pct_prod_piezas), 0)} color={semaforo(prom(d => d.pct_prod_piezas), meta)} />
                        <Kpi titulo="Prod. PHH" valor={pct(prom(d => d.prod_phh), 0)} color={semaforo(prom(d => d.prod_phh), meta)} />
                        {esMs && <Kpi titulo="Prod. KG/HH" valor={pct(prom(d => d.pct_prod_kghh), 0)} color={semaforo(prom(d => d.pct_prod_kghh), meta)} />}
                        <Kpi titulo="MOD" valor={numero(prom(d => d.mo_real))} detalle={`teórica ${numero(prom(d => d.mo_teorica))}`} />
                    </div>
                    )}
            </div>
            {error && <div className="p-2.5 bg-red-50 border border-red-300 rounded-xl text-xs font-bold text-red-800">{error}</div>}
            {!dias ? <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div> : !lista.length ? (
                <div className="py-16"><SinDatos texto={`Sin días de ${NOMBRE_PLANTA_PROD[planta]} para los filtros elegidos`} /></div>
            ) : (
                <>
                    {/* 2. Producción y productividad (dos por fila desde 1024 px) */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                        <Recuadro titulo={`${esMs ? 'Piezas (acabado)' : esFv ? 'Acabado (conversión)' : 'Piezas'} por ${gran}`} alto={240}>
                            <RealVsObjetivo datos={realObj(d => d.real_piezas, d => d.obj_piezas)} nombreReal="Real" nombreObj="Objetivo" {...clic} />
                        </Recuadro>
                        {esMs ? (
                            <Recuadro titulo={`Kilogramos entregados al CEDI por ${gran}`} alto={240}>
                                <RealVsObjetivo datos={realObj(d => d.kg_real, d => d.kg_objetivo)} nombreReal="Kg real" nombreObj="Kg objetivo" {...clic} />
                            </Recuadro>
                        ) : esFv ? (
                            <Recuadro titulo={`Pintura (conversión) por ${gran}`} alto={240}>
                                <RealVsObjetivo datos={realObj(d => det(d, 'real_pintura_conversion'), d => d.obj_piezas)} nombreReal="Pintura" nombreObj="Objetivo" color="#7B8E90" {...clic} />
                            </Recuadro>
                        ) : (
                            <Recuadro titulo={`Piezas hora hombre (PHH) por ${gran}`} alto={240}>
                                <RealVsObjetivo datos={realObj(d => d.real_phh, d => d.obj_phh)} nombreReal="Real PHH" nombreObj="Objetivo PHH" dec={2} {...clic} />
                            </Recuadro>
                        )}
                        <Recuadro titulo={`Productividad por ${gran}`} alto={260}>
                            <BarrasPct datos={g.serie(d => prodPlanta(d, params))} meta={meta} {...clic} />
                        </Recuadro>
                        {/* Paros que explican la productividad: los del día (o mes) tocado, o las causas principales del periodo */}
                        <ParosDelDia paros={paros} lista={parosVista} tipo={tipo} onTipo={v => { setTipo(v); setModoSel(null) }}
                            titulo={sel ? g.titulo(sel) : null} porDia={g.porDia} />
                    </div>

                    {/* 3. Paros reflejados y reales */}
                    <div className="bg-[#F6F3EE] rounded-xl border border-[#e2ded5] p-2.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-black text-[#324354]">Paros {tipo === 'REFLEJADO' ? 'reflejados' : tipo === 'REAL' ? 'reales' : '(reales y reflejados)'} · {numero(minutosParos)} min{sel ? ` · ${g.titulo(sel)}` : ''}{modoSel ? ` · ${modoSel.toLowerCase()}` : ''}
                                {perdTotal != null && <span className={`ml-2 align-middle inline-block px-2 py-0.5 rounded-md text-[11px] font-black ${perdTotal > params.objetivos_perdidas.total ? 'bg-rose-50 text-[#d14747]' : 'bg-emerald-50 text-[#3b8f50]'}`} title="Minutos de paros reflejados ÷ tiempo laborado">Pérdidas {pct(perdTotal, 0)} · obj. {pct(params.objetivos_perdidas.total, 0)}</span>}</h3>
                            <div className="flex flex-wrap items-center gap-2">
                                <Selector<TipoParo> valor={tipo} onChange={v => { setTipo(v); setModoSel(null) }} opciones={[{ id: 'REFLEJADO', label: 'Reflejados' }, { id: 'REAL', label: 'Reales' }, { id: 'TODOS', label: 'Todos' }]} />
                                <Selector<Familia | 'TODAS'> valor={familia} onChange={v => { setFamilia(v); setModoSel(null) }} opciones={[{ id: 'TODAS', label: 'Todas' }, ...FAMILIAS.map(f => ({ id: f, label: NOMBRE_FAMILIA[f] }))]} />
                                {modoSel && <button type="button" onClick={() => setModoSel(null)} className="h-6 px-2 rounded border border-gray-300 bg-white text-[10px] font-black text-[#254153]">Quitar modo</button>}
                            </div>
                        </div>
                        {!paros ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div> : (
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                                <div className="lg:col-span-7 min-w-0"><Recuadro titulo={`Pérdidas por familia por ${gran}`} alto={210}><PerdidasApiladas datos={perdidas} objetivo={params.objetivos_perdidas.total} {...clic} /></Recuadro></div>
                                <div className="lg:col-span-5 min-w-0">
                                    <Recuadro titulo={`Paros por ${agrupacion === 'modo' ? 'modo de pérdida' : agrupacion} (min)`} alto={210}
                                        derecha={<Selector<'modo' | 'proceso' | 'equipo'> valor={agrupacion} onChange={setAgrupacion} opciones={[{ id: 'modo', label: 'Modo' }, { id: 'proceso', label: 'Proceso' }, { id: 'equipo', label: 'Equipo' }]} />}>
                                        {agrupacion === 'modo'
                                            ? <BarrasH datos={porModo.slice(0, 8)} unidad="min" ancho={130} onClick={k => setModoSel(x => (x === k ? null : k))} seleccion={modoSel} />
                                            : agrupacion === 'proceso'
                                                ? <BarrasH datos={agrupar(parosModo, p => p.proceso, 8)} unidad="min" ancho={130} color="#7B8E90" />
                                                : <BarrasH datos={agrupar(parosModo.filter(p => (p.equipo || '').trim().toUpperCase() !== 'NO APLICA'), p => p.equipo, 8)} unidad="min" ancho={130} color="#b8423e" />}
                                    </Recuadro>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 4. Uso de máquina (MS) / producción por tipo (FV) y récords */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                        {esMs && (
                            <div className="lg:col-span-10 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                <Recuadro titulo={`ADM por ${gran} · ${pct(totPiezas ? totAdm / totPiezas : null, 0)} del acabado`} alto={190}>
                                    <RealVsObjetivo datos={realObj(d => det(d, 'adm'), d => d.real_piezas)} nombreReal="ADM" nombreObj="Acabado" {...clic} />
                                </Recuadro>
                                <Recuadro titulo={`CNC pulido por ${gran}`} alto={190}>
                                    <RealVsObjetivo datos={realObj(d => det(d, 'cnc_pulido'), () => null)} nombreReal="CNC" nombreObj="" {...clic} />
                                </Recuadro>
                                <Recuadro titulo={`Mesones (con mesas de trabajo y barras) por ${gran}`} alto={190}>
                                    <RealVsObjetivo datos={realObj(d => det(d, 'mesones'), () => null)} nombreReal="Mesones" nombreObj="" {...clic} />
                                </Recuadro>
                            </div>
                        )}
                        {esFv && (
                            <div className="lg:col-span-10 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                {(['acabado', 'pintura'] as const).map(proc => (
                                    <Recuadro key={proc} titulo={`${proc === 'acabado' ? 'Acabado' : 'Pintura'} por tipo de bañera (piezas por ${gran})`} alto={190}>
                                        <Apiladas datos={g.claves.map(k => ({ label: g.etiqueta(k), ...Object.fromEntries((['sencillas', 'hidros', 'multis'] as const).map(t => [t, promedio(lista.filter(d => g.clave(d.fecha) === k).map(d => det(d, `real_${proc}_${t}`)))])) }))}
                                            series={[{ k: 'sencillas', nombre: 'Sencillas', color: '#9cc3d5' }, { k: 'hidros', nombre: 'Hidros', color: '#324354' }, { k: 'multis', nombre: 'Multis', color: '#deb841' }]} />
                                    </Recuadro>
                                ))}
                            </div>
                        )}
                        <div className={`${esMs || esFv ? 'lg:col-span-2' : 'lg:col-span-12'} bg-[#25323f] rounded-xl p-3 grid grid-cols-2 sm:grid-cols-5 ${esMs || esFv ? 'lg:grid-cols-1' : ''} gap-2 content-start`}>
                            <span className="col-span-full flex items-center gap-1.5 text-[11px] font-black uppercase text-[#deb841]"><Trophy className="w-4 h-4" /> Récords</span>
                            {records.map(x => (
                                <div key={x.titulo} className="text-center" title={x.r ? `el ${fechaLarga(x.r.fecha)}` : undefined}>
                                    <span className="block text-[10px] font-black uppercase text-[#deb841]">{x.titulo}</span>
                                    <span className="block text-xl font-black text-[#59a96a] leading-tight">{x.r ? numero(x.r.valor, x.dec) : '—'}</span>
                                    {x.r && <span className="block text-[9px] text-white/60">{fechaLarga(x.r.fecha)}</span>}
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
