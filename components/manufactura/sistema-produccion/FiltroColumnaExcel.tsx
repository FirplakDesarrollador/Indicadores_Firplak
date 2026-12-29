'use client'

// Copia de components/ui/FiltroColumnaExcel.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/manufactura/sistema-produccion.md.
// Encabezado de columna con filtro estilo Excel (02/12/2026): ordenar A→Z / Z→A, buscar y marcar los valores a mostrar.
// La lista se abre en un portal (no la corta el contenedor de la tabla). Sin valores marcados = todos.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowDownAZ, ArrowUp, ArrowUpAZ, Filter, X } from 'lucide-react'

export type Orden = { col: string; dir: 'asc' | 'desc' } | null

/** Selección "ninguno" (al quitar "(Seleccionar todo)"): un valor que ninguna fila tiene, así la tabla queda vacía
 *  hasta marcar los valores que se quieren ver, como en Excel. Sin valores = todos. */
export const NINGUNO = '\u0000ninguno'

export default function FiltroColumnaExcel({ col, titulo, valores, seleccion, onSeleccion, orden, onOrden, alinear = 'left', ayuda, tema = 'oscuro', compacto = false }: {
    col: string
    titulo: string
    /** Valores posibles con su cantidad de filas */
    valores: { valor: string; n: number }[]
    seleccion: string[]
    onSeleccion: (v: string[]) => void
    orden: Orden
    onOrden: (o: Orden) => void
    alinear?: 'left' | 'center'
    ayuda?: string
    /** 'oscuro' (encabezado navy, texto blanco) o 'claro' (encabezado claro, texto gris) */
    tema?: 'oscuro' | 'claro'
    /** Encabezado más pequeño (tablas con muchas columnas) */
    compacto?: boolean
}) {
    const claro = tema === 'claro'
    const colActivo = claro ? 'text-amber-600' : 'text-amber-300'
    const colTitulo = claro ? 'text-slate-600' : 'text-white'
    const colFiltro = claro ? 'text-slate-400' : 'text-white/70'
    const colFiltroFill = claro ? 'fill-amber-600' : 'fill-amber-300'
    const hover = claro ? 'hover:bg-slate-100' : 'hover:bg-white/10'
    const [abierto, setAbierto] = useState(false)
    const [q, setQ] = useState('')
    const [pos, setPos] = useState({ x: 0, y: 0 })
    const btn = useRef<HTMLButtonElement>(null)
    const caja = useRef<HTMLDivElement>(null)
    const activo = seleccion.length > 0
    const ordenada = orden?.col === col ? orden.dir : null

    useEffect(() => {
        if (!abierto) return
        const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAbierto(false) }
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
        document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc)
        return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
    }, [abierto])

    const visibles = useMemo(() => valores.filter(v => v.valor.toLowerCase().includes(q.trim().toLowerCase())), [valores, q])
    const marcado = (v: string) => !activo || seleccion.includes(v)
    const alternar = (v: string) => {
        const base = activo ? seleccion.filter(x => x !== NINGUNO) : valores.map(x => x.valor)
        const next = base.includes(v) ? base.filter(x => x !== v) : [...base, v]
        onSeleccion(next.length === valores.length ? [] : next.length ? next : [NINGUNO])
    }
    const ninguno = activo && seleccion.every(x => x === NINGUNO)

    const abrir = () => {
        const r = btn.current?.getBoundingClientRect()
        if (r) setPos({ x: Math.min(r.left, window.innerWidth - 250), y: r.bottom + 4 })
        setQ(''); setAbierto(a => !a)
    }

    return (
        <>
            {/* Título + ordenar (clic: menor a mayor → mayor a menor → sin orden) y embudo para filtrar */}
            <span className={`inline-flex items-center gap-0.5 ${alinear === 'center' ? 'justify-center' : ''}`}>
                <button type="button" title={ayuda ? `${ayuda}. Clic para ordenar` : `Ordenar por ${titulo}`}
                    onClick={() => onOrden(ordenada === 'asc' ? { col, dir: 'desc' } : ordenada === 'desc' ? null : { col, dir: 'asc' })}
                    className={`inline-flex items-center gap-1 ${compacto ? 'text-[8.5px] tracking-tight gap-0.5 px-0.5' : 'text-[10px] tracking-wider px-1'} font-bold uppercase leading-tight text-left rounded py-0.5 ${hover} ${activo || ordenada ? colActivo : colTitulo}`}>
                    {titulo}
                    {/* Sin flechas cuando no está ordenada (el orden se elige en el embudo); solo indica la columna ordenada */}
                    {ordenada === 'asc' ? <ArrowUp size={compacto ? 10 : 12} /> : ordenada === 'desc' ? <ArrowDown size={compacto ? 10 : 12} /> : null}
                </button>
                <button ref={btn} type="button" onClick={abrir} title={`Filtrar ${titulo}`}
                    className={`${compacto ? 'p-0' : 'p-0.5'} rounded ${hover} shrink-0 ${activo ? colActivo : colFiltro}`}>
                    <Filter size={compacto ? 9 : 11} className={activo ? colFiltroFill : 'opacity-70'} />
                </button>
            </span>
            {abierto && typeof document !== 'undefined' && createPortal(
                <div ref={caja} style={{ position: 'fixed', left: Math.max(8, pos.x), top: pos.y, zIndex: 300 }}
                    className="w-60 bg-white border border-[#e2ded5] rounded-xl shadow-2xl p-2 text-xs normal-case tracking-normal font-normal text-slate-700">
                    <button type="button" onClick={() => { onOrden({ col, dir: 'asc' }); setAbierto(false) }} className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 ${ordenada === 'asc' ? 'font-black text-[#324354]' : ''}`}><ArrowDownAZ size={14} /> Ordenar de menor a mayor</button>
                    <button type="button" onClick={() => { onOrden({ col, dir: 'desc' }); setAbierto(false) }} className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 ${ordenada === 'desc' ? 'font-black text-[#324354]' : ''}`}><ArrowUpAZ size={14} /> Ordenar de mayor a menor</button>
                    {ordenada && <button type="button" onClick={() => { onOrden(null); setAbierto(false) }} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><X size={14} /> Quitar orden</button>}
                    <div className="border-t border-slate-100 my-1.5" />
                    <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar…" className="w-full h-7 px-2 mb-1.5 rounded-lg border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-[#7B8E90]" />
                    {q.trim() && visibles.length > 0 ? (
                        // Como Excel: con una búsqueda escrita, marcar solo lo que coincide (ej. "12/2026" = todo diciembre)
                        <button type="button" onClick={() => { const v = visibles.map(x => x.valor); onSeleccion(v.length === valores.length ? [] : v) }}
                            className="w-full text-left flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer font-bold text-[#324354]">
                            <Filter size={12} /> Ver solo los {visibles.length} resultados de la búsqueda
                        </button>
                    ) : (
                        <label className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer font-bold">
                            <input type="checkbox" className="accent-[#324354]" checked={!activo} ref={el => { if (el) el.indeterminate = activo && !ninguno }}
                                onChange={() => onSeleccion(activo ? [] : [NINGUNO])} /> (Seleccionar todo)
                        </label>
                    )}
                    <div className="max-h-56 overflow-y-auto">
                        {visibles.map(v => (
                            <label key={v.valor} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer">
                                <input type="checkbox" className="accent-[#324354]" checked={marcado(v.valor)} onChange={() => alternar(v.valor)} />
                                <span className="flex-1 truncate" title={v.valor}>{v.valor}</span>
                                <span className="text-[10px] text-slate-400">{v.n}</span>
                            </label>
                        ))}
                        {!visibles.length && <p className="px-2 py-2 text-slate-400">Sin coincidencias</p>}
                    </div>
                    {activo && <button type="button" onClick={() => onSeleccion([])} className="w-full mt-1.5 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-[#324354]">Borrar filtro</button>}
                </div>,
                document.body
            )}
        </>
    )
}
