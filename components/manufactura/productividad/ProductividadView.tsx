'use client'

// Copia de components/productividad/ProductividadView.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/manufactura/productividad.md.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, BarChart3, ChevronDown, Download, ListOrdered, Loader2, Maximize2, Minimize2, Search, TrendingUp } from 'lucide-react'
import FiltroPbi, { semanaIso } from '@/components/manufactura/app/calidad/FiltroPbi'
import {
    FAMILIAS, NOMBRE_FAMILIA, NOMBRE_PLANTA_PROD, PARAMETROS_INICIALES, PLANTAS_PROD, indicadoresFirplak, prodPlanta, promedio,
    type DiaPlanta, type Familia, type ParametrosProd, type Paro, type PlantaProd
} from '@/lib/manufactura/app/productividad/calculo'
import { cargarActivas, cargarDias, cargarParametros, cargarParos } from '@/lib/manufactura/app/productividad/datos'
import { BarrasH, BarrasPct, Columnas, LineaPct, PerdidasApiladas, Recuadro, Tarjeta, numero, pct, semaforo } from './graficas'
import TableroPlanta from './TableroPlanta'

// Tablero de Control → Productividad. Reemplaza el Power BI "Nivel de Productividad" (hojas FPK1–FPK4, Top paros,
// PHH MS, PHH MBL-CEFI, MBL1–MBL3) con los datos de Supabase (productividad.sql) y el registro diario.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
// Tres pestañas. El desplegable "Vista" (General FIRPLAK o una planta) filtra las tres por igual.
type Tab = 'productividad' | 'mantenimiento' | 'detalle'
const TABS: { id: Tab; label: string; icono: React.ReactNode }[] = [
    { id: 'productividad', label: 'Productividad', icono: <TrendingUp size={14} /> },
    { id: 'mantenimiento', label: 'Mantenimiento', icono: <BarChart3 size={14} /> },
    { id: 'detalle', label: 'Detalle de paros', icono: <ListOrdered size={14} /> },
]
// Orden de las plantas en el desplegable de vista (como lo pidió el usuario)
const ORDEN_VISTA_PLANTA: PlantaProd[] = ['MS', 'FV', 'RTM', 'MBL', 'CEFI']

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const etiquetaMes = (k: string, variosAnios: boolean) => `${MESES[Number(k.slice(5, 7)) - 1].slice(0, 3)}${variosAnios ? ` ${k.slice(2, 4)}` : ''}`
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`

interface Periodo { anios: number[]; meses: number[]; semanas: string[]; dias: string[] }
const enPeriodo = (f: string, p: Periodo) =>
    (!p.anios.length || p.anios.includes(Number(f.slice(0, 4)))) && (!p.meses.length || p.meses.includes(Number(f.slice(5, 7)))) &&
    (!p.semanas.length || p.semanas.includes(semanaIso(f).clave)) && (!p.dias.length || p.dias.includes(f))

/** Agrupa por mes y promedia (como el Power BI: promedio de los días). */
function porMes<T extends { fecha: string }>(filas: T[], valor: (x: T) => number | null | undefined) {
    const m = new Map<string, (number | null | undefined)[]>()
    for (const x of filas) { const k = x.fecha.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k)!.push(valor(x)) }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ k, valor: promedio(v) }))
}
/** Serie diaria si son pocos días, semanal si son muchos. */
function seguimiento<T extends { fecha: string }>(filas: T[], valor: (x: T) => number | null | undefined) {
    const dias = [...new Set(filas.map(f => f.fecha))]
    if (dias.length <= 45) {
        // Si todas las fechas son del mismo mes (mes filtrado), el eje muestra solo el día para que quepan más.
        const unMes = new Set(filas.map(f => f.fecha.slice(0, 7))).size <= 1
        return { gran: 'Diario', datos: filas.map(x => ({ key: x.fecha, label: unMes ? String(Number(x.fecha.slice(8, 10))) : fechaCorta(x.fecha), titulo: x.fecha.split('-').reverse().join('/'), valor: valor(x) ?? null })) }
    }
    // Con varios años seleccionados se promedia la MISMA semana entre años (clave "Snn"); con un solo año, cada semana del año ("AAAA-Snn").
    const variosA = new Set(filas.map(f => f.fecha.slice(0, 4))).size > 1
    const m = new Map<string, (number | null | undefined)[]>()
    for (const x of filas) { const s = semanaIso(x.fecha); const k = variosA ? `S${String(s.semana).padStart(2, '0')}` : s.clave; if (!m.has(k)) m.set(k, []); m.get(k)!.push(valor(x)) }
    return {
        gran: 'Semanal', datos: [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => variosA
            ? { key: k, label: `S${Number(k.slice(1))}`, titulo: `Semana ${Number(k.slice(1))} · promedio de años`, valor: promedio(v) }
            : { key: k, label: `S${Number(k.slice(6))}`, titulo: `Semana ${Number(k.slice(6))} · ${k.slice(0, 4)}`, valor: promedio(v) })
    }
}

export default function ProductividadView() {
    const [tab, setTab] = useState<Tab>('productividad')
    const [vista, setVista] = useState<'general' | PlantaProd>('general')
    const [dias, setDias] = useState<DiaPlanta[]>([])
    const [activas, setActivas] = useState<Map<string, string>>(new Map())
    const [params, setParams] = useState<ParametrosProd>(PARAMETROS_INICIALES)
    const [paros, setParos] = useState<Paro[] | null>(null)
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [version, setVersion] = useState(0)

    const anioActual = Number(hoy().slice(0, 4))
    const [periodo, setPeriodo] = useState<Periodo>({ anios: [anioActual], meses: [], semanas: [], dias: [] })
    // La planta elegida en "Vista" filtra TODAS las pestañas (Productividad, Mantenimiento y Detalle).
    // General FIRPLAK = todas las plantas; una planta = solo esa.
    const plantasFiltro: string[] = vista === 'general' ? [] : [vista]

    // Pantalla completa (para presentar en TV/junta): agranda el recuadro a toda la pantalla
    const seccionRef = useRef<HTMLElement>(null)
    const [pantallaCompleta, setPantallaCompleta] = useState(false)
    useEffect(() => {
        const onChange = () => setPantallaCompleta(document.fullscreenElement === seccionRef.current)
        document.addEventListener('fullscreenchange', onChange)
        return () => document.removeEventListener('fullscreenchange', onChange)
    }, [])
    const alternarPantallaCompleta = () => {
        if (document.fullscreenElement) { document.exitFullscreen?.(); return }
        seccionRef.current?.requestFullscreen?.().catch(() => {})
    }

    useEffect(() => {
        let vivo = true
        setCargando(true)
        Promise.all([cargarDias(), cargarActivas(), cargarParametros()])
            .then(([d, a, p]) => { if (!vivo) return; setDias(d); setActivas(a); setParams(p); setError(null) })
            .catch(e => vivo && setError(e instanceof Error ? e.message : String(e)))
            .finally(() => vivo && setCargando(false))
        return () => { vivo = false }
    }, [version])

    // Los paros (≈14 mil filas) se usan en Mantenimiento, Detalle y en el "Top de paros" de Productividad: se cargan una vez.
    useEffect(() => {
        if (paros) return
        cargarParos({ desde: '2023-01-01' }).then(setParos).catch(e => setError(e instanceof Error ? e.message : String(e)))
    }, [paros])

    // Opciones de filtros con datos
    const fechas = useMemo(() => [...new Set(dias.map(d => d.fecha))].sort(), [dias])
    const aniosDisp = useMemo(() => [...new Set([...fechas.map(f => Number(f.slice(0, 4))), anioActual])].sort((a, b) => b - a), [fechas, anioActual])
    const fechasAnioMes = fechas.filter(f => (!periodo.anios.length || periodo.anios.includes(Number(f.slice(0, 4)))) && (!periodo.meses.length || periodo.meses.includes(Number(f.slice(5, 7)))))
    const variosAnios = (periodo.anios.length || aniosDisp.length) > 1
    const opcSemana = useMemo(() => {
        const m = new Map<string, string>(); fechasAnioMes.forEach(f => { const s = semanaIso(f); m.set(s.clave, `Semana ${s.semana}${variosAnios ? ` · ${s.anio}` : ''}`) })
        return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([value, label]) => ({ value, label }))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fechasAnioMes.join(), variosAnios])
    const opcDia = fechasAnioMes.filter(f => !periodo.semanas.length || periodo.semanas.includes(semanaIso(f).clave)).map(f => ({ value: f, label: f.split('-').reverse().join('/') }))
    const set = (k: keyof Periodo, v: (string | number)[]) => setPeriodo(p => {
        const n = { ...p, [k]: v } as Periodo
        if (k === 'anios' || k === 'meses') { n.semanas = []; n.dias = [] }
        if (k === 'semanas') n.dias = []
        return n
    })

    const filtros = (
        <div className="flex flex-nowrap items-end gap-2 justify-end">
            {/* Vista (planta) con el mismo formato que los demás filtros: etiqueta arriba + control redondeado h-6 */}
            <div className="relative flex-1 sm:flex-none min-w-[116px] sm:w-32">
                <div className="flex items-center h-3 mb-0.5"><span className="text-[8px] font-bold text-slate-500">Vista</span></div>
                <div className="relative">
                    <select value={vista} onChange={e => setVista(e.target.value as 'general' | PlantaProd)}
                        title="Filtrar por planta (o General FIRPLAK = todas). Aplica a las tres pestañas."
                        className="w-full h-6 bg-white border border-slate-300 rounded px-2 pr-6 text-[9px] font-semibold text-slate-800 outline-none focus:border-[#324354] appearance-none cursor-pointer truncate">
                        <option value="general">General FIRPLAK</option>
                        {ORDEN_VISTA_PLANTA.map(p => <option key={p} value={p}>{p} · {NOMBRE_PLANTA_PROD[p]}</option>)}
                    </select>
                    <ChevronDown className="w-3 h-3 text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
            </div>
            <FiltroPbi compacto titulo="Año" seleccion={periodo.anios.map(String)} opciones={aniosDisp.map(a => ({ value: String(a), label: String(a) }))} onChange={v => set('anios', v.map(Number))} onBorrar={() => set('anios', [])} puedeBorrar={periodo.anios.length > 0} />
            <FiltroPbi compacto titulo="Mes" seleccion={periodo.meses.map(String)} opciones={MESES.map((m, i) => ({ value: String(i + 1), label: m }))} onChange={v => set('meses', v.map(Number))} onBorrar={() => set('meses', [])} puedeBorrar={periodo.meses.length > 0} />
            <FiltroPbi compacto titulo="Semana" seleccion={periodo.semanas} opciones={opcSemana} onChange={v => set('semanas', v)} onBorrar={() => set('semanas', [])} puedeBorrar={periodo.semanas.length > 0} />
            <FiltroPbi compacto titulo="Día" seleccion={periodo.dias} opciones={opcDia} onChange={v => set('dias', v)} onBorrar={() => set('dias', [])} puedeBorrar={periodo.dias.length > 0} />
        </div>
    )

    return (
        <section ref={seccionRef} className={`relative bg-white shadow-sm border border-[#e2ded5] space-y-3 ${pantallaCompleta ? 'rounded-none p-4 overflow-y-auto' : 'rounded-2xl p-3.5 sm:p-4'}`}>
            {/* Todo en un solo renglón: título, vista (General/planta), pestañas, filtros de periodo y pantalla completa.
                flex-nowrap + overflow-x-auto: en pantallas angostas se desplaza en horizontal en vez de bajar a otra fila. */}
            <div className="flex flex-nowrap items-end gap-x-3 gap-y-2 pb-3 border-b border-slate-100 overflow-x-auto scrollbar-hide">
                <div className="flex items-end gap-1.5 shrink-0">
                    {/* Pestañas: Productividad · Mantenimiento · Detalle de paros */}
                    {TABS.map(t => (
                        <button key={t.id} onClick={() => setTab(t.id)}
                            className={`flex items-center gap-1.5 h-7 px-3 rounded-lg font-bold text-[11px] sm:text-xs whitespace-nowrap ${tab === t.id ? 'bg-[#324354] text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}>
                            {t.icono}{t.label}
                        </button>
                    ))}
                </div>
                <div className="flex items-end gap-2 ml-auto shrink-0">
                    {filtros}
                    <button type="button" onClick={alternarPantallaCompleta}
                        className="p-1.5 bg-white border border-[#e2ded5] hover:bg-[#F6F3EE] text-[#324354] rounded-lg shadow-2xs shrink-0"
                        title={pantallaCompleta ? 'Salir de pantalla completa' : 'Ver en pantalla completa (para presentar en TV o reunión)'}>
                        {pantallaCompleta ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-2.5 bg-red-50 border border-red-300 rounded-xl text-xs font-bold text-red-800 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {error}</div>
            )}

            {cargando ? (
                <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
            ) : tab === 'productividad' ? (
                vista === 'general'
                    ? <General dias={dias} activas={activas} params={params} periodo={periodo} plantas={[]} paros={paros} variosAnios={variosAnios} nombre="General FIRPLAK" pantallaCompleta={pantallaCompleta}
                        aplicarMes={(anio, mes) => setPeriodo(p => ({ ...p, anios: [anio], meses: mes == null ? [] : [mes], semanas: [], dias: [] }))}
                        aplicarDia={dia => setPeriodo(p => ({ ...p, dias: dia == null ? [] : [dia] }))} />
                    : <TableroPlanta params={params} periodo={periodo} variosAnios={variosAnios} version={version} planta={vista} onPlanta={p => setVista(p)} />
            ) : tab === 'mantenimiento' ? (
                paros ? <Paros paros={paros} periodo={periodo} plantas={plantasFiltro} /> : <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
            ) : (
                paros ? <DetalleParos paros={paros} periodo={periodo} plantas={plantasFiltro} /> : <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
            )}
        </section>
    )
}

// ------------------------------------------------------------------------------------------------
// General FIRPLAK (FPK1): productividad ponderada de las plantas activas y pérdidas por familia
// ------------------------------------------------------------------------------------------------
function General({ dias, activas, params, periodo, plantas, paros, variosAnios, nombre, pantallaCompleta, aplicarMes, aplicarDia }: { dias: DiaPlanta[]; activas: Map<string, string>; params: ParametrosProd; periodo: Periodo; plantas: PlantaProd[]; paros: Paro[] | null; variosAnios: boolean; nombre: string; pantallaCompleta?: boolean; aplicarMes: (anio: number, mes: number | null) => void; aplicarDia: (dia: string | null) => void }) {
    // Por defecto se muestra el mes en curso (se puede quitar para ver todo el año).
    const [mesSel, setMesSel] = useState<string | null>(hoy().slice(0, 7))
    // Día/semana resaltado al clicar un punto en el gráfico diario: solo filtra los recuadros y la gráfica por planta (no las de mes/año).
    const [puntoSel, setPuntoSel] = useState<string | null>(null)
    // Si el usuario filtra por Mes/Semana/Día en los desplegables, ese filtro manda y el resaltado del mes en curso se ignora.
    const filtroExplicito = periodo.meses.length > 0 || periodo.semanas.length > 0 || periodo.dias.length > 0
    // Con un solo año seleccionado el navegador muestra meses; con "Todas" o varios años muestra un bar por año.
    const navAnual = periodo.anios.length !== 1
    const mesEfectivo = (filtroExplicito || navAnual) ? null : mesSel
    // Mes resaltado = el seleccionado en los desplegables (un solo año + un solo mes) o, si no hay filtro explícito, el mes en curso.
    const mesPeriodo = (periodo.anios.length === 1 && periodo.meses.length === 1 && !periodo.semanas.length)
        ? `${periodo.anios[0]}-${String(periodo.meses[0]).padStart(2, '0')}` : null
    const mesResaltado = mesPeriodo || mesEfectivo
    const todos = useMemo(() => indicadoresFirplak(dias, activas, params, plantas.length ? plantas : PLANTAS_PROD), [dias, activas, params, plantas])
    const ind = todos.filter(i => i.prod != null && enPeriodo(i.fecha, periodo))
    const indSel = mesEfectivo ? ind.filter(i => i.fecha.startsWith(mesEfectivo)) : ind
    // Navegador mensual: siempre muestra todos los meses del año (solo filtra por Año), para poder clicar y filtrar el resto.
    const indNav = todos.filter(i => i.prod != null && (!periodo.anios.length || periodo.anios.includes(Number(i.fecha.slice(0, 4)))))
    // Navegador diario/semanal: respeta Año/Mes/Semana pero ignora el Día, para que al clicar un día (y reflejarlo en el filtro Día) la propia gráfica no se colapse a un punto.
    const indDiaNav = todos.filter(i => i.prod != null && enPeriodo(i.fecha, { ...periodo, dias: [] }))
    const indDiaNavSel = mesEfectivo ? indDiaNav.filter(i => i.fecha.startsWith(mesEfectivo)) : indDiaNav
    // Barras por año: usan "ind" (respeta Mes/Semana/Día) → p. ej. con Mes = Diciembre muestran el diciembre de cada año. Barras por mes: usan "indNav" (todos los meses del año, para navegar).
    const navDatos = navAnual
        ? [...new Set(ind.map(i => i.fecha.slice(0, 4)))].sort().map(y => ({ key: y, label: y, titulo: y, valor: promedio(ind.filter(i => i.fecha.startsWith(y)).map(i => i.prod)) }))
        : porMes(indNav, i => i.prod).map(m => ({ key: m.k, label: etiquetaMes(m.k, variosAnios), titulo: `${MESES[Number(m.k.slice(5, 7)) - 1]} ${m.k.slice(0, 4)}`, valor: m.valor }))
    const seg = seguimiento(indDiaNavSel, i => i.prod)
    // Navegador de pérdidas: por año (si Año = Todas/varios) o por mes (si un solo año), igual que la gráfica de productividad.
    const basePerd = navAnual ? ind : indNav
    const perdMes = (navAnual ? [...new Set(ind.map(i => i.fecha.slice(0, 4)))].sort() : [...new Set(indNav.map(i => i.fecha.slice(0, 7)))].sort()).map(k => {
        const del = basePerd.filter(i => i.fecha.startsWith(k))
        const label = navAnual ? k : etiquetaMes(k, variosAnios)
        const titulo = navAnual ? k : `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`
        const r: Record<string, number | string | null> = { key: k, label, titulo, total: promedio(del.map(i => i.totalPerdidas)) }
        FAMILIAS.forEach(f => { r[f] = promedio(del.map(i => i.perdidas?.[f])) })
        return r
    }) as ({ key: string; label: string; total: number | null } & Partial<Record<Familia, number>>)[]
    // Clic en una barra del navegador (año o mes): refleja la selección en los desplegables y filtra el resto.
    const clicNav = (k: string) => { setMesSel(null); setPuntoSel(null); if (navAnual) { aplicarMes(Number(k), null) } else { const yaSel = mesResaltado === k && filtroExplicito; aplicarMes(Number(k.slice(0, 4)), yaSel ? null : Number(k.slice(5, 7))) } }
    // Día reflejado en el filtro Día (un solo día): resalta ese punto en la gráfica diaria.
    const diaFiltrado = periodo.dias.length === 1 ? periodo.dias[0] : null
    // El punto (día/semana) solo vale si existe en la serie diaria mostrada; si no, se ignora (p. ej. al cambiar de mes).
    const puntoValido = (diaFiltrado && seg.datos.some(d => d.key === diaFiltrado)) ? diaFiltrado
        : (puntoSel && seg.datos.some(d => d.key === puntoSel)) ? puntoSel : null
    const filtraPunto = (fecha: string) => {
        if (!puntoValido) return true
        if (seg.gran === 'Diario') return fecha === puntoValido
        const s = semanaIso(fecha)
        return puntoValido.length <= 3 ? `S${String(s.semana).padStart(2, '0')}` === puntoValido : s.clave === puntoValido
    }
    // Productividad promedio por planta en el periodo (cada planta con su propio indicador). Si hay un día clicado, se filtra a ese día.
    const porPlanta = (plantas.length ? plantas : PLANTAS_PROD).map(pl => ({
        key: pl, label: pl, titulo: NOMBRE_PLANTA_PROD[pl],
        valor: promedio(dias.filter(d => d.planta === pl && enPeriodo(d.fecha, periodo) && (!mesEfectivo || d.fecha.startsWith(mesEfectivo)) && filtraPunto(d.fecha)).map(d => prodPlanta(d, params))),
    }))
    const meta = params.objetivo_productividad
    const obj = params.objetivos_perdidas
    const prom = promedio(indSel.map(i => i.prod))
    const perdTot = promedio(indSel.map(i => i.totalPerdidas))
    const colorPerd = (v: number | null, o: number) => (v == null ? undefined : v <= o ? '#59a96a' : v <= o * 1.5 ? '#b8941f' : '#d14747')
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
                <Tarjeta destacada titulo="Productividad" valor={pct(prom)} detalle={`${indSel.length} día(s)`} />
                <Tarjeta titulo="Piezas Hora Hombre" valor={pct(promedio(indSel.map(i => i.phh)))} color={semaforo(promedio(indSel.map(i => i.phh)), meta)} detalle={`meta ${pct(meta, 0)}`} />
                <Tarjeta titulo="Pérdidas totales" valor={pct(perdTot)} color={colorPerd(perdTot, obj.total)} detalle={`obj. ${pct(obj.total, 0)}`} />
                {(['EXPLOTACION', 'AVERIA', 'INDUCIDO', 'FUNCIONAL'] as Familia[]).map(f => {
                    const v = promedio(indSel.map(i => i.perdidas?.[f]))
                    return <Tarjeta key={f} titulo={NOMBRE_FAMILIA[f]} valor={pct(v)} color={colorPerd(v, obj[f])} detalle={`obj. ${pct(obj[f], 0)}`} />
                })}
            </div>
            {mesResaltado && <p className="text-[11px] font-bold text-[#324354]">Mostrando {MESES[Number(mesResaltado.slice(5, 7)) - 1]} {mesResaltado.slice(0, 4)} · <button className="underline" onClick={() => { setMesSel(null); if (filtroExplicito) aplicarMes(Number(mesResaltado.slice(0, 4)), null) }}>quitar</button></p>}
            <div className="grid grid-cols-1 min-[1200px]:grid-cols-2 gap-3">
                <Recuadro titulo={`Productividad % ${navAnual ? 'año' : 'mes'} ${nombre}`} alto={pantallaCompleta ? '50vh' : 300}><BarrasPct datos={navDatos} meta={meta} onClick={clicNav} seleccion={navAnual ? null : mesResaltado} /></Recuadro>
                <Recuadro titulo={`Productividad % ${seg.gran.toLowerCase()} ${nombre}`} alto={pantallaCompleta ? '50vh' : 300}><LineaPct datos={seg.datos} meta={meta} onClick={k => {
                    // Clic en un día: lo refleja en el filtro Día (y filtra recuadros/KPIs); la propia gráfica diaria no se colapsa (usa indDiaNav). En modo Semanal mantiene el resaltado local.
                    if (seg.gran === 'Diario') { setPuntoSel(null); aplicarDia(diaFiltrado === k ? null : k) }
                    else setPuntoSel(s => (s === k ? null : k))
                }} seleccion={puntoValido} /></Recuadro>
            </div>
            {puntoValido && <p className="text-[11px] font-bold text-[#324354]">Plantas del {seg.gran === 'Diario' ? puntoValido.split('-').reverse().join('/') : puntoValido.length <= 3 ? `Semana ${Number(puntoValido.slice(1))}` : `Semana ${Number(puntoValido.slice(6))} · ${puntoValido.slice(0, 4)}`} · <button className="underline" onClick={() => { setPuntoSel(null); if (diaFiltrado) aplicarDia(null) }}>quitar</button></p>}
            {/* Debajo de las 2 gráficas: un recuadro por planta con su productividad del periodo filtrado, siempre en un solo renglón. */}
            <div className="grid grid-cols-5 gap-2">
                {[...porPlanta].sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1)).map(p => (
                    <Tarjeta key={p.key} grande titulo={`${p.key} · ${p.titulo}`} valor={pct(p.valor)} color={semaforo(p.valor, meta)} detalle={`meta ${pct(meta, 0)}`} />
                ))}
            </div>
            <div className="grid grid-cols-1 min-[1200px]:grid-cols-2 gap-3">
                <Recuadro titulo={`Pérdidas por familia por ${navAnual ? 'año' : 'mes'}`} alto={320}
                    subtitulo={<span className="text-[10px] font-bold text-slate-500">Objetivo {pct(obj.total, 0)}: explotación {pct(obj.EXPLOTACION, 0)} · averías {pct(obj.AVERIA, 0)} · inducido {pct(obj.INDUCIDO, 0)} · funcional {pct(obj.FUNCIONAL, 0)}</span>}>
                    <PerdidasApiladas datos={perdMes} objetivo={obj.total} onClick={clicNav} seleccion={navAnual ? null : mesResaltado} />
                </Recuadro>
                <Recuadro titulo="Productividad % por planta" alto={320}><BarrasPct datos={[...porPlanta].sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1))} meta={meta} /></Recuadro>
            </div>
            <p className="text-[10px] text-slate-400">FIRPLAK = promedio ponderado de las plantas activas cada día (pesos {PLANTAS_PROD.map(p => `${p} ${pct(params.pesos[p], 0)}`).join(' · ')}). MS se mide en kilos desde el {params.inicio_ms_kg.split('-').reverse().join('/')}. Pérdidas = minutos de paros reflejados ÷ tiempo laborado.</p>
            <TopParos paros={paros} periodo={periodo} plantas={plantas} />
        </div>
    )
}

// ------------------------------------------------------------------------------------------------
// Top de paros (dentro de Productividad): las causas, máquinas, modos y plantas que más paran.
// Usa solo los paros "reflejados" (los que cuentan en la productividad) y respeta el periodo/día filtrado.
// ------------------------------------------------------------------------------------------------
function TopParos({ paros, periodo, plantas }: { paros: Paro[] | null; periodo: Periodo; plantas: PlantaProd[] }) {
    if (!paros) return (
        <div className="pt-1">
            <h3 className="text-base sm:text-lg font-black text-[#324354] mb-2">Top de paros</h3>
            <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        </div>
    )
    const lista = paros.filter(p => enPeriodo(p.fecha, periodo) && (!plantas.length || plantas.includes(norm(p.planta) as PlantaProd)) && norm(p.tipo) === 'REFLEJADO')
    const totalH = horas(lista)
    const conEquipo = lista.filter(p => norm(p.equipo) && norm(p.equipo) !== 'NO APLICA')
    return (
        <div className="pt-1 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base sm:text-lg font-black text-[#324354]">Top de paros</h3>
                <span className="text-[11px] font-bold text-slate-500">{numero(totalH, 1)} horas de paro reflejado · {numero(lista.length)} paro(s) en el periodo</span>
            </div>
            <div className="grid grid-cols-1 min-[1200px]:grid-cols-2 gap-3">
                <Recuadro titulo="Top causas de paro (horas)" alto={360}><BarrasH datos={agrupar(lista, p => p.descripcion, 10)} unidad="h" color="#7B8E90" /></Recuadro>
                <Recuadro titulo="Top máquinas / equipos (horas)" alto={360}><BarrasH datos={agrupar(conEquipo, p => p.equipo, 10)} unidad="h" color="#b8423e" /></Recuadro>
                <Recuadro titulo="Top modo de pérdida (horas)" alto={360}><BarrasH datos={agrupar(lista, p => p.modo_perdida, 10)} unidad="h" color="#324354" /></Recuadro>
                <Recuadro titulo="Horas de paro por planta" alto={360}><Columnas datos={agrupar(lista, p => p.planta)} unidad="h" color="#7B8E90" /></Recuadro>
            </div>
            <Recuadro titulo="Horas de paro por área responsable" alto={320}><BarrasH datos={agrupar(lista, p => p.area_responsable, 12)} unidad="h" color="#b8941f" /></Recuadro>
            <p className="text-[10px] text-slate-400">Solo paros reflejados (los que afectan la productividad). Respeta el filtro de periodo y el día seleccionado.</p>
        </div>
    )
}

// ------------------------------------------------------------------------------------------------
// Paros y pérdidas (FPK2, FPK3, Top paros): horas de paro por área, planta, modo, equipo y causa
// ------------------------------------------------------------------------------------------------
const horas = (lista: Paro[]) => lista.reduce((s, p) => s + p.minutos, 0) / 60
function agrupar(lista: Paro[], clave: (p: Paro) => string | null, top = 0) {
    const m = new Map<string, number>()
    for (const p of lista) { const k = (clave(p) || 'Sin dato').trim() || 'Sin dato'; m.set(k, (m.get(k) || 0) + p.minutos / 60) }
    const r = [...m.entries()].map(([key, valor]) => ({ key, valor: Math.round(valor * 10) / 10 })).sort((a, b) => b.valor - a.valor)
    return top ? r.slice(0, top) : r
}
const norm = (s: string | null) => (s || '').trim().toUpperCase()

function filtrosParos(paros: Paro[], periodo: Periodo, plantas: string[]) {
    return paros.filter(p => enPeriodo(p.fecha, periodo) && (!plantas.length || plantas.includes(norm(p.planta))))
}

function Paros({ paros, periodo, plantas }: { paros: Paro[]; periodo: Periodo; plantas: string[] }) {
    const [familias, setFamilias] = useState<string[]>([])
    const [tipos, setTipos] = useState<string[]>(['REFLEJADO'])
    const [areas, setAreas] = useState<string[]>([])
    const [sel, setSel] = useState<{ campo: 'area' | 'modo' | 'planta' | 'equipo'; valor: string } | null>(null)
    const base = filtrosParos(paros, periodo, plantas)
    const opc = (f: (p: Paro) => string | null) => [...new Set(base.map(p => norm(f(p))).filter(Boolean))].sort().map(v => ({ value: v, label: v }))
    const filtrados = base.filter(p => (!familias.length || familias.includes(norm(p.familia))) && (!tipos.length || tipos.includes(norm(p.tipo))) && (!areas.length || areas.includes(norm(p.area_responsable))))
    const campo = { area: (p: Paro) => p.area_responsable, modo: (p: Paro) => p.modo_perdida, planta: (p: Paro) => p.planta, equipo: (p: Paro) => p.equipo }
    const conSel = (excepto?: string) => (sel && sel.campo !== excepto ? filtrados.filter(p => (campo[sel.campo](p) || 'Sin dato').trim() === sel.valor) : filtrados)
    const toggle = (c: 'area' | 'modo' | 'planta' | 'equipo') => (k: string) => setSel(s => (s?.campo === c && s.valor === k ? null : { campo: c, valor: k }))
    const total = conSel()
    const averias = total.filter(p => norm(p.familia) === 'AVERIA')
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-start gap-2">
                <FiltroPbi compacto titulo="Familia" seleccion={familias} opciones={opc(p => p.familia)} onChange={setFamilias} onBorrar={() => setFamilias([])} puedeBorrar={familias.length > 0} />
                <FiltroPbi compacto titulo="Tipo de paro" seleccion={tipos} opciones={opc(p => p.tipo)} onChange={setTipos} onBorrar={() => setTipos([])} puedeBorrar={tipos.length > 0} />
                <FiltroPbi compacto titulo="Área responsable" seleccion={areas} opciones={opc(p => p.area_responsable)} onChange={setAreas} onBorrar={() => setAreas([])} puedeBorrar={areas.length > 0} />
                {sel && <button onClick={() => setSel(null)} className="h-7 mt-3 px-2.5 rounded-lg bg-[#324354]/10 text-[#324354] text-[11px] font-bold">Quitar selección: {sel.valor} ✕</button>}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <Tarjeta destacada titulo="Total pérdidas (horas)" valor={numero(horas(total), 1)} detalle={`${numero(total.reduce((s, p) => s + p.minutos, 0))} min`} />
                <Tarjeta titulo="Paros registrados" valor={numero(total.length)} />
                <Tarjeta titulo="Averías (horas)" valor={numero(horas(averias), 1)} detalle={`${averias.length} paro(s)`} />
                <Tarjeta titulo="Tiempo medio por avería (min)" valor={numero(averias.length ? averias.reduce((s, p) => s + p.minutos, 0) / averias.length : null, 0)} detalle="objetivo 20" />
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                <Recuadro titulo="Horas de paro por área responsable" alto={280}><Columnas datos={agrupar(conSel('area'), campo.area)} unidad="h" onClick={toggle('area')} seleccion={sel?.campo === 'area' ? sel.valor : null} /></Recuadro>
                <Recuadro titulo="Horas de paro por planta" alto={280}><Columnas datos={agrupar(conSel('planta'), campo.planta)} unidad="h" color="#7B8E90" onClick={toggle('planta')} seleccion={sel?.campo === 'planta' ? sel.valor : null} /></Recuadro>
                <Recuadro titulo="Modo de pérdida (horas)" alto={340}><BarrasH datos={agrupar(conSel('modo'), campo.modo, 12)} unidad="h" onClick={toggle('modo')} seleccion={sel?.campo === 'modo' ? sel.valor : null} /></Recuadro>
                <Recuadro titulo="Top equipos (horas)" alto={340}><BarrasH datos={agrupar(conSel('equipo').filter(p => norm(p.equipo) && norm(p.equipo) !== 'NO APLICA'), campo.equipo, 12)} unidad="h" color="#b8423e" onClick={toggle('equipo')} seleccion={sel?.campo === 'equipo' ? sel.valor : null} /></Recuadro>
            </div>
            <Recuadro titulo="Top causas de paro (horas)" alto={360}><BarrasH datos={agrupar(total, p => p.descripcion, 15)} unidad="h" color="#7B8E90" /></Recuadro>
            <p className="text-[10px] text-slate-400">Por defecto se ven los paros reflejados (los que cuentan en la productividad). Clic en una barra filtra las demás gráficas.</p>
        </div>
    )
}

// ------------------------------------------------------------------------------------------------
// Detalle de paros (FPK4): tabla con búsqueda y descarga a Excel
// ------------------------------------------------------------------------------------------------
function DetalleParos({ paros, periodo, plantas }: { paros: Paro[]; periodo: Periodo; plantas: string[] }) {
    const [buscar, setBuscar] = useState('')
    const [limite, setLimite] = useState(200)
    const b = buscar.trim().toLowerCase()
    const lista = filtrosParos(paros, periodo, plantas).filter(p => !b || [p.descripcion, p.equipo, p.modo_perdida, p.familia, p.proceso, p.area_responsable, p.responsable, p.tipo].some(v => (v || '').toLowerCase().includes(b)))
    const exportar = async () => {
        const XLSX = await import('xlsx')
        const ws = XLSX.utils.json_to_sheet(lista.map(p => ({ Fecha: p.fecha.split('-').reverse().join('/'), Planta: p.planta, Proceso: p.proceso || '', Familia: p.familia || '', 'Modo de pérdida': p.modo_perdida || '', Equipo: p.equipo || '', Descripción: p.descripcion || '', 'Tiempo (min)': p.minutos, 'Tipo de paro': p.tipo || '', 'Área responsable': p.area_responsable || '', Responsable: p.responsable || '' })))
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Paros'); XLSX.writeFile(wb, `paros-productividad.xlsx`)
    }
    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-[420px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar causa, equipo, modo, área…" className="w-full h-8 pl-8 pr-2 border border-slate-300 rounded-lg text-xs font-bold text-[#324354] outline-none focus:border-[#324354]" />
                </div>
                <span className="text-xs font-bold text-slate-500">{numero(lista.length)} paro(s) · {numero(horas(lista), 1)} h</span>
                <button onClick={exportar} disabled={!lista.length} className="ml-auto h-8 px-3 rounded-lg border border-[#324354] text-[#324354] text-xs font-bold flex items-center gap-1.5 hover:bg-[#F6F3EE] disabled:opacity-40"><Download size={14} /> Excel</button>
            </div>
            <div className="overflow-auto max-h-[600px] border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-[#324354] text-white text-[10px] uppercase">
                        <tr>{['Fecha', 'Planta', 'Familia', 'Proceso', 'Equipo', 'Modo de pérdida', 'Descripción', 'Min', 'Tipo', 'Área'].map(h => <th key={h} className="px-2 py-2 text-left font-bold whitespace-nowrap">{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {lista.slice(0, limite).map((p, i) => (
                            <tr key={p.id ?? i} className="hover:bg-[#F6F3EE]">
                                <td className="px-2 py-1.5 whitespace-nowrap font-bold text-[#324354]">{p.fecha.split('-').reverse().join('/')}</td>
                                <td className="px-2 py-1.5">{p.planta}</td>
                                <td className="px-2 py-1.5">{p.familia}</td>
                                <td className="px-2 py-1.5">{p.proceso}</td>
                                <td className="px-2 py-1.5">{p.equipo}</td>
                                <td className="px-2 py-1.5">{p.modo_perdida}</td>
                                <td className="px-2 py-1.5 min-w-[220px]">{p.descripcion}</td>
                                <td className="px-2 py-1.5 text-right font-bold">{numero(p.minutos)}</td>
                                <td className="px-2 py-1.5">{p.tipo}</td>
                                <td className="px-2 py-1.5">{p.area_responsable}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {lista.length > limite && <button onClick={() => setLimite(l => l + 500)} className="text-xs font-bold text-[#324354] underline">Ver más ({numero(lista.length - limite)} restantes)</button>}
        </div>
    )
}
