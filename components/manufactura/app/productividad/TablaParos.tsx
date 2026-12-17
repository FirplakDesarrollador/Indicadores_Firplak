'use client'

// Copia de components/productividad/TablaParos.tsx de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Loader2, Pencil, PencilLine, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { supabase } from '@/lib/manufactura/client'
import { FAMILIAS, NOMBRE_PLANTA_PROD, PLANTAS_PROD, type Paro, type PlantaProd } from '@/lib/manufactura/app/productividad/calculo'
import { AREAS_RESPONSABLES, EQUIPOS_POR_PLANTA, MODOS_PERDIDA, PROCESOS_POR_PLANTA, RESPONSABLES, TIPOS_PARO } from '@/lib/manufactura/app/productividad/listasParos'
import { agregarParo, cargarParos, catalogoParos, editarParo, editarParos, quitarParo, type ParoEditable } from '@/lib/manufactura/app/productividad/datos'
import { crearClasificador, faltanCampos } from '@/lib/manufactura/app/productividad/clasificarParo'

// Tablero de Control → Paros: la tabla BD_PAROS del Excel "Nivel de productividad", para revisar y corregir
// los paros que registran los supervisores. Nada se borra: editar guarda una versión nueva y deja la anterior
// inactiva; quitar deja el paro inactivo. Los minutos de pérdidas del día se recalculan solos.
// Edición general: todas las filas se vuelven editables y se guardan juntas; "Completar vacíos" llena proceso,
// familia, modo, equipo, área y responsable con el histórico (como se llenaba BD_PAROS).

const hoy = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10)
const inicioMes = () => `${hoy().slice(0, 8)}01`
const fechaCorta = (f: string) => f.split('-').reverse().join('/')
const POR_PAGINA = 100

const COLUMNAS: { k: keyof ParoEditable; t: string; ancho: string }[] = [
    { k: 'fecha', t: 'Fecha', ancho: 'w-[112px]' },
    { k: 'planta', t: 'Planta', ancho: 'w-[86px]' },
    { k: 'proceso', t: 'Proceso', ancho: 'w-[120px]' },
    { k: 'familia', t: 'Familia', ancho: 'w-[130px]' },
    { k: 'modo_perdida', t: 'Modo pérdida', ancho: 'w-[150px]' },
    { k: 'equipo', t: 'Equipo', ancho: 'w-[130px]' },
    { k: 'descripcion', t: 'Descripción', ancho: 'min-w-[260px]' },
    { k: 'minutos', t: 'Tiempo total (min)', ancho: 'w-[84px]' },
    { k: 'tipo', t: 'Tipo de paro', ancho: 'w-[130px]' },
    { k: 'area_responsable', t: 'Área responsable', ancho: 'w-[140px]' },
    { k: 'responsable', t: 'Responsable', ancho: 'w-[130px]' },
]
const CLASIFICACION = ['proceso', 'familia', 'modo_perdida', 'equipo', 'area_responsable', 'responsable'] as const

const vacio = (planta: string): ParoEditable => ({
    fecha: hoy(), planta, proceso: null, familia: null, modo_perdida: null, equipo: null, descripcion: '', minutos: 0,
    tipo: 'REFLEJADO', area_responsable: null, responsable: null,
})

/** Cambia un campo del borrador. Proceso y equipo dependen de la planta: si no existen en la nueva planta se vuelven a elegir. */
function conCambio(b: ParoEditable, k: keyof ParoEditable, v: string): ParoEditable {
    const n = { ...b, [k]: k === 'minutos' ? (v === '' ? 0 : Number(v.replace(',', '.'))) : (k === 'descripcion' || k === 'fecha' ? v : v || null) } as ParoEditable
    if (k === 'planta') {
        if (n.proceso && !(PROCESOS_POR_PLANTA[v] || []).includes(n.proceso)) n.proceso = null
        if (n.equipo && !(EQUIPOS_POR_PLANTA[v] || []).includes(n.equipo)) n.equipo = null
    }
    return n
}
const igual = (a: ParoEditable, b: ParoEditable) => COLUMNAS.every(c => String(a[c.k] ?? '') === String(b[c.k] ?? ''))

export default function TablaParos() {
    const [desde, setDesde] = useState(inicioMes())
    const [hasta, setHasta] = useState(hoy())
    const [planta, setPlanta] = useState<string>('MS')
    const [tipo, setTipo] = useState<string>('TODOS')
    const [buscar, setBuscar] = useState('')
    const [soloVacios, setSoloVacios] = useState(false)
    const [paros, setParos] = useState<Paro[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [aviso, setAviso] = useState<string | null>(null)
    const [email, setEmail] = useState<string | null>(null)
    const [editando, setEditando] = useState<number | 'nuevo' | null>(null)
    const [borrador, setBorrador] = useState<ParoEditable | null>(null)
    // Edición general: borradores por id de paro (solo los que cambian)
    const [general, setGeneral] = useState(false)
    const [cambios, setCambios] = useState<Map<number, ParoEditable>>(new Map())
    const [completando, setCompletando] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [version, setVersion] = useState(0)
    const [mostrar, setMostrar] = useState(POR_PAGINA)

    // Solo lectura en el portal (D3): no se corrige ni se agrega nada, así que no hace falta el correo de la sesión.
    useEffect(() => {
        let vivo = true
        setParos(null); setError(null)
        cargarParos({ desde, hasta }).then(p => vivo && setParos(p)).catch(e => vivo && setError(e instanceof Error ? e.message : String(e)))
        return () => { vivo = false }
    }, [desde, hasta, version])

    const lista = useMemo(() => {
        const q = buscar.trim().toLowerCase()
        return (paros || []).filter(p => (planta === 'TODAS' || (p.planta || '').toUpperCase() === planta)
            && (tipo === 'TODOS' || (p.tipo || '').toUpperCase() === tipo)
            && (!soloVacios || faltanCampos(p))
            && (!q || [p.descripcion, p.proceso, p.modo_perdida, p.equipo, p.area_responsable, p.responsable, p.familia].some(v => (v || '').toLowerCase().includes(q))))
            .sort((a, b) => b.fecha.localeCompare(a.fecha) || (a.planta || '').localeCompare(b.planta || '') || (b.minutos || 0) - (a.minutos || 0))
    }, [paros, planta, tipo, buscar, soloVacios])
    const totalMin = lista.reduce((s, p) => s + (Number(p.minutos) || 0), 0)
    const conVacios = lista.filter(faltanCampos).length
    const visibles = lista.slice(0, mostrar)

    // ---------- Edición de un paro ----------
    const empezar = (p: Paro | null) => {
        setAviso(null); setError(null)
        if (p) { setEditando(p.id!); setBorrador({ ...p }) }
        else { setEditando('nuevo'); setBorrador(vacio(planta === 'TODAS' ? 'MS' : planta)) }
    }
    const cancelar = () => { setEditando(null); setBorrador(null) }
    const guardar = async () => {
        if (!borrador) return
        setGuardando(true); setError(null)
        try {
            if (editando === 'nuevo') { await agregarParo(borrador, email); setAviso('Paro agregado. Las pérdidas del día se recalcularon.') }
            else {
                const anterior = (paros || []).find(p => p.id === editando)
                if (anterior) { await editarParo(anterior, borrador, email); setAviso('Paro corregido (la versión anterior queda en el historial). Las pérdidas del día se recalcularon.') }
            }
            cancelar(); setVersion(v => v + 1)
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
        } finally { setGuardando(false) }
    }
    const quitar = async (p: Paro) => {
        if (!confirm(`¿Quitar el paro "${p.descripcion}" (${p.minutos} min) del ${fechaCorta(p.fecha)}?`)) return
        setGuardando(true); setError(null)
        try { await quitarParo(p, email); setAviso('Paro quitado (queda inactivo, no se borra). Las pérdidas del día se recalcularon.'); setVersion(v => v + 1) }
        catch (e) { setError(e instanceof Error ? e.message : String(e)) }
        finally { setGuardando(false) }
    }

    // ---------- Edición general ----------
    const abrirGeneral = () => { setAviso(null); setError(null); cancelar(); setCambios(new Map()); setGeneral(true) }
    const cerrarGeneral = () => {
        if (cambios.size && !confirm(`Hay ${cambios.size} paro(s) con cambios sin guardar. ¿Descartarlos?`)) return
        setGeneral(false); setCambios(new Map())
    }
    const cambiarGeneral = (p: Paro, k: keyof ParoEditable, v: string) => setCambios(m => {
        const n = new Map(m)
        const nuevo = conCambio(m.get(p.id!) ?? { ...p }, k, v)
        if (igual(nuevo, p)) n.delete(p.id!); else n.set(p.id!, nuevo)
        return n
    })
    /** Llena los campos vacíos de los paros filtrados con el histórico (quedan como cambios por revisar, no se guardan solos). */
    const completarVacios = async () => {
        setCompletando(true); setError(null); setAviso(null)
        try {
            const pendientes = lista.filter(p => faltanCampos(cambios.get(p.id!) as Paro ?? p))
            const plantas = [...new Set(pendientes.map(p => (p.planta || '').toUpperCase()))].filter(p => (PLANTAS_PROD as readonly string[]).includes(p)) as PlantaProd[]
            const historico = (await Promise.all(plantas.map(p => catalogoParos(p)))).flat()
            const clasificar = crearClasificador(historico)
            let n = 0
            const m = new Map(cambios)
            for (const p of pendientes) {
                const actual = m.get(p.id!) ?? { ...p }
                const sug = clasificar(actual.planta, actual.descripcion || '', actual)
                if (!Object.keys(sug).length) continue
                const nuevo = { ...actual, ...sug }
                if (!igual(nuevo, p)) { m.set(p.id!, nuevo); n++ }
            }
            setCambios(m); setGeneral(true)
            setAviso(n ? `Se completaron ${n} paro(s) con el histórico (resaltados). Revise y oprima «Guardar cambios».` : 'No se encontró cómo completar los paros vacíos: llénelos a mano.')
        } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
        finally { setCompletando(false) }
    }
    const guardarGeneral = async () => {
        const lote = [...cambios.entries()].map(([id, nuevo]) => ({ anterior: (paros || []).find(p => p.id === id)!, nuevo })).filter(x => x.anterior)
        if (!lote.length) return
        setGuardando(true); setError(null)
        try {
            const n = await editarParos(lote, email)
            setAviso(`${n} paro(s) corregidos (las versiones anteriores quedan en el historial). Las pérdidas de los días se recalcularon.`)
            setGeneral(false); setCambios(new Map()); setVersion(v => v + 1)
        } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
        finally { setGuardando(false) }
    }

    // ---------- Celdas ----------
    const campo = 'w-full border border-amber-300 rounded-md px-1.5 py-1 text-[11px] font-semibold text-[#324354] bg-white outline-none focus:ring-2 focus:ring-amber-200'
    const editor = (b: ParoEditable, k: keyof ParoEditable, cambiar: (k: keyof ParoEditable, v: string) => void, original?: Paro) => {
        const v = b[k] ?? ''
        const marcado = original && String(original[k as keyof Paro] ?? '') !== String(v) ? 'ring-2 ring-amber-400 bg-amber-50' : ''
        if (k === 'fecha') return <input type="date" value={String(v)} onChange={e => cambiar(k, e.target.value)} className={`${campo} ${marcado}`} />
        // Lista desplegable con las opciones del Excel (hoja LISTAS); si el valor guardado no está en la lista, se muestra igual
        const lista = (ops: readonly string[], vacioTxt = 'Elegir…') => {
            const actual = String(v || '').trim()
            const fuera = actual && !ops.some(o => o.toUpperCase() === actual.toUpperCase())
            return (
                <select value={fuera ? actual : (ops.find(o => o.toUpperCase() === actual.toUpperCase()) ?? '')} onChange={e => cambiar(k, e.target.value)} className={`${campo} pr-5 ${marcado}`} title={actual}>
                    <option value="">{vacioTxt}</option>
                    {fuera && <option value={actual}>{actual} (fuera de lista)</option>}
                    {ops.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
            )
        }
        const pl = String(b.planta || '').toUpperCase()
        if (k === 'planta') return lista(PLANTAS_PROD)
        if (k === 'proceso') return lista(PROCESOS_POR_PLANTA[pl] || [], pl ? 'Elegir…' : 'Elija la planta')
        if (k === 'familia') return lista(FAMILIAS)
        if (k === 'modo_perdida') return lista(MODOS_PERDIDA)
        if (k === 'equipo') return lista(EQUIPOS_POR_PLANTA[pl] || [], pl ? 'Elegir…' : 'Elija la planta')
        if (k === 'tipo') return lista(TIPOS_PARO)
        if (k === 'area_responsable') return lista(AREAS_RESPONSABLES)
        if (k === 'responsable') return lista(RESPONSABLES)
        if (k === 'minutos') return <input type="number" min={0} step="any" value={String(v)} onChange={e => cambiar(k, e.target.value)} className={`${campo} text-right ${marcado}`} />
        if (k === 'descripcion') return <textarea rows={2} value={String(v)} onChange={e => cambiar(k, e.target.value)} className={`${campo} resize-y ${marcado}`} />
        return <input value={String(v)} onChange={e => cambiar(k, e.target.value)} className={`${campo} ${marcado}`} />
    }
    const celda = (p: Paro, k: keyof ParoEditable) => {
        const v = p[k as keyof Paro]
        if (k === 'fecha') return fechaCorta(String(v))
        if (k === 'minutos') return <span className="font-black text-[#324354]">{Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 })}</span>
        if (k === 'tipo') return <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${String(v).toUpperCase() === 'REAL' ? 'bg-rose-50 text-[#b8423e]' : 'bg-[#324354]/10 text-[#324354]'}`}>{String(v || '—')}</span>
        if (v == null || v === '') return (CLASIFICACION as readonly string[]).includes(k) ? <span className="inline-block w-10 h-1.5 rounded bg-amber-200" title="Sin llenar" /> : <span className="text-slate-300">—</span>
        return String(v)
    }
    const filaEdicion = (key: string) => (
        <tr key={key} className="bg-amber-50/60 align-top">
            {COLUMNAS.map(c => <td key={c.k} className="px-1.5 py-1.5 border-b border-amber-200">{editor(borrador!, c.k, (k, v) => setBorrador(b => (b ? conCambio(b, k, v) : b)))}</td>)}
            <td className="px-1.5 py-1.5 border-b border-amber-200 whitespace-nowrap">
                <button type="button" onClick={guardar} disabled={guardando} title="Guardar" className="p-1.5 rounded-md bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">{guardando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}</button>
                <button type="button" onClick={cancelar} disabled={guardando} title="Cancelar" className="ml-1 p-1.5 rounded-md bg-white border border-slate-300 text-slate-600 hover:bg-slate-50"><X className="w-3.5 h-3.5" /></button>
            </td>
        </tr>
    )

    const boton = 'h-7 px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1 disabled:opacity-40'
    return (
        <section className={`bg-white rounded-2xl p-3.5 sm:p-4 shadow-sm border space-y-3 ${general ? 'border-amber-500 ring-4 ring-amber-100' : 'border-[#e2ded5]'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                    <h2 className="text-base sm:text-lg font-black text-[#324354] flex items-center gap-2">Paros
                        {general && <span className="text-[10px] font-black uppercase text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">Modo edición</span>}
                    </h2>
                    <p className="text-[11px] text-slate-500">Igual que BD_PAROS. Solo consulta: los paros se corrigen en la app de Manufactura.</p>
                </div>
                {/* Solo lectura en el portal (D3): sin Completar vacíos, Editar varios ni Agregar paro */}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex -space-x-px">
                    {['TODAS', ...PLANTAS_PROD].map(p => (
                        <button key={p} type="button" onClick={() => { setPlanta(p); setMostrar(POR_PAGINA) }} title={p === 'TODAS' ? 'Todas las plantas' : NOMBRE_PLANTA_PROD[p as keyof typeof NOMBRE_PLANTA_PROD]}
                            className={`h-7 px-2.5 border text-[11px] font-black first:rounded-l-lg last:rounded-r-lg ${planta === p ? 'bg-[#324354] border-[#324354] text-white z-10' : 'bg-white border-slate-300 text-[#324354] hover:bg-slate-50'}`}>{p === 'TODAS' ? 'Todas' : p}</button>
                    ))}
                </div>
                <label className="flex items-center gap-1 font-bold text-slate-500">Desde <input type="date" value={desde} onChange={e => setDesde(e.target.value)} disabled={general} className="h-7 border border-slate-300 rounded-lg px-1.5 text-[11px] font-bold text-[#324354]" /></label>
                <label className="flex items-center gap-1 font-bold text-slate-500">Hasta <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} disabled={general} className="h-7 border border-slate-300 rounded-lg px-1.5 text-[11px] font-bold text-[#324354]" /></label>
                <select value={tipo} onChange={e => setTipo(e.target.value)} className="h-7 border border-slate-300 rounded-lg px-1.5 text-[11px] font-bold text-[#324354]">
                    <option value="TODOS">Reales y reflejados</option><option value="REFLEJADO">Reflejados</option><option value="REAL">Reales</option>
                </select>
                <label className="flex items-center gap-1 font-bold text-slate-600 cursor-pointer"><input type="checkbox" checked={soloVacios} onChange={e => setSoloVacios(e.target.checked)} className="w-3.5 h-3.5 accent-[#324354]" /> Solo con campos vacíos</label>
                <div className="relative flex-1 min-w-[160px] max-w-[320px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar descripción, equipo, responsable…" className="w-full h-7 border border-slate-300 rounded-lg pl-7 pr-2 text-[11px] font-semibold outline-none focus:border-[#324354]" />
                </div>
                <span className="ml-auto font-black text-[#324354]">{lista.length} paro(s) · {totalMin.toLocaleString('es-CO', { maximumFractionDigits: 1 })} min</span>
            </div>

            {aviso && <p className="text-xs font-bold rounded-lg px-3 py-1.5 text-emerald-800 bg-emerald-50 border border-emerald-200">{aviso}</p>}
            {error && <p className="text-xs font-bold rounded-lg px-3 py-1.5 text-rose-800 bg-rose-50 border border-rose-200 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {error}</p>}

            <div className="border border-slate-200 rounded-xl overflow-auto max-h-[calc(100dvh-300px)]">
                <table className="w-full text-[11.5px] min-w-[1400px]">
                    <thead className="sticky top-0 z-10 bg-[#324354] text-white text-[10px] uppercase tracking-wider">
                        <tr>
                            {COLUMNAS.map(c => <th key={c.k} className={`text-left px-1.5 py-2 font-black ${c.ancho}`}>{c.t}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {editando === 'nuevo' && filaEdicion('nuevo')}
                        {!paros ? (
                            <tr><td colSpan={COLUMNAS.length} className="py-12 text-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400 inline" /></td></tr>
                        ) : !lista.length ? (
                            <tr><td colSpan={COLUMNAS.length} className="py-10 text-center text-xs font-bold italic text-slate-400">Sin paros para los filtros elegidos</td></tr>
                        ) : visibles.map(p => {
                            if (editando === p.id) return filaEdicion(String(p.id))
                            if (general) {
                                const b = cambios.get(p.id!) ?? p
                                const cambiado = cambios.has(p.id!)
                                return (
                                    <tr key={p.id} className={`align-top ${cambiado ? 'bg-amber-50/70' : ''}`}>
                                        {COLUMNAS.map(c => <td key={c.k} className="px-1 py-1 border-b border-slate-100">{editor(b, c.k, (k, v) => cambiarGeneral(p, k, v), p)}</td>)}
                                        <td className="px-1.5 py-1.5 border-b border-slate-100 whitespace-nowrap">
                                            {cambiado && <button type="button" onClick={() => setCambios(m => { const n = new Map(m); n.delete(p.id!); return n })} title="Deshacer los cambios de esta fila" className="p-1 rounded text-slate-500 hover:bg-slate-200"><X className="w-3.5 h-3.5" /></button>}
                                        </td>
                                    </tr>
                                )
                            }
                            return (
                                <tr key={p.id} className="group align-top hover:bg-[#F6F3EE]">
                                    {COLUMNAS.map(c => <td key={c.k} className={`px-1.5 py-1.5 border-b border-slate-100 text-slate-700 ${c.k === 'minutos' ? 'text-right' : ''} ${c.k === 'descripcion' ? 'font-semibold' : ''}`}>{celda(p, c.k)}</td>)}
                                </tr>
                            )
                        })}
                        {lista.length > mostrar && (
                            <tr><td colSpan={COLUMNAS.length} className="py-2 text-center">
                                <button type="button" onClick={() => setMostrar(m => m + POR_PAGINA)} className="px-3 py-1 rounded-lg border border-slate-300 text-[11px] font-black text-[#324354] hover:bg-slate-50">Mostrar {Math.min(POR_PAGINA, lista.length - mostrar)} más (de {lista.length - mostrar} restantes)</button>
                            </td></tr>
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    )
}
