// Copia de lib/productividad/datos.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import { supabase } from '@/lib/manufactura/client'
import { PARAMETROS_INICIALES, conMinutosDeParos, calcularDia, type DiaPlanta, type ParametrosProd, type Paro, type PlantaProd } from './calculo'

// Lectura y registro de productividad en Supabase (tablas de productividad.sql)

const COLS_DIA = 'fecha, planta, tiempo_min, mo_teorica, mo_real, obj_piezas, real_piezas, pct_prod_piezas, obj_prod, obj_phh, real_phh, prod_phh, kg_objetivo, kg_real, pct_prod_kg, kghh_real, kghh_objetivo, pct_prod_kghh, min_funcional, min_inducido, min_explotacion, min_averia, min_averia_real, paros_averia_real'
const COLS_PARO = 'id, fecha, planta, proceso, familia, modo_perdida, equipo, descripcion, minutos, tipo, area_responsable, responsable'

const faltaTabla = (m: string) => /prod_(dia_planta|paros|parametros|plantas_activas)/.test(m) && /(does not exist|schema cache|not find)/i.test(m)
export const mensajeError = (m: string) => (faltaTabla(m) ? 'Falta ejecutar productividad.sql en Supabase (y cargar el histórico).' : m)

const aNum = (v: unknown) => (v == null || v === '' ? null : Number(v))

// Supabase devuelve como máximo 1000 filas por consulta: se pide por páginas
async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
    const salida: T[] = []
    for (let i = 0; ; i += 1000) {
        const { data, error } = await consulta(i, i + 999)
        if (error) throw new Error(mensajeError(error.message))
        salida.push(...(data || []))
        if (!data || data.length < 1000) break
    }
    return salida
}

const normalizarDia = (r: Record<string, unknown>): DiaPlanta => {
    const d = { ...r } as unknown as DiaPlanta
    for (const k of Object.keys(r)) if (k !== 'fecha' && k !== 'planta' && k !== 'detalle') (d as unknown as Record<string, unknown>)[k] = aNum(r[k])
    for (const k of ['min_funcional', 'min_inducido', 'min_explotacion', 'min_averia', 'min_averia_real', 'paros_averia_real'] as const) d[k] = Number(d[k]) || 0
    return d
}

/** Días de las plantas (con detalle solo si se pide: es pesado). */
export async function cargarDias(opts: { desde?: string; plantas?: PlantaProd[]; conDetalle?: boolean } = {}): Promise<DiaPlanta[]> {
    const filas = await todas<Record<string, unknown>>((a, b) => {
        let q = supabase.from('prod_dia_planta').select(opts.conDetalle ? `${COLS_DIA}, detalle` : COLS_DIA).order('fecha').order('planta').range(a, b)
        if (opts.desde) q = q.gte('fecha', opts.desde)
        if (opts.plantas?.length) q = q.in('planta', opts.plantas)
        return q as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>
    })
    return filas.map(normalizarDia)
}

// Los paros no se borran: al volver a guardar un día, los anteriores quedan con activo = false (prod_paros_activo.sql).
// Mientras no exista la columna se leen todos.
let columnaActivo: Promise<boolean> | null = null
const hayActivo = () => (columnaActivo ??= Promise.resolve(supabase.from('prod_paros').select('activo').limit(1)).then(r => !r.error, () => false))

export async function cargarParos(opts: { desde?: string; hasta?: string } = {}): Promise<Paro[]> {
    const activo = await hayActivo()
    const filas = await todas<Paro>((a, b) => {
        let q = supabase.from('prod_paros').select(COLS_PARO).order('fecha', { ascending: false }).order('id').range(a, b)
        if (activo) q = q.eq('activo', true)
        if (opts.desde) q = q.gte('fecha', opts.desde)
        if (opts.hasta) q = q.lte('fecha', opts.hasta)
        return q as unknown as PromiseLike<{ data: Paro[] | null; error: { message: string } | null }>
    })
    return filas.map(p => ({ ...p, minutos: Number(p.minutos) || 0 }))
}

export async function cargarActivas(): Promise<Map<string, string>> {
    const filas = await todas<{ fecha: string; plantas: string }>((a, b) => supabase.from('prod_plantas_activas').select('fecha, plantas').range(a, b) as unknown as PromiseLike<{ data: { fecha: string; plantas: string }[] | null; error: { message: string } | null }>)
    return new Map(filas.map(f => [f.fecha, f.plantas]))
}

export async function cargarParametros(): Promise<ParametrosProd> {
    const { data, error } = await supabase.from('prod_parametros').select('clave, valor')
    if (error) throw new Error(mensajeError(error.message))
    const p: ParametrosProd = JSON.parse(JSON.stringify(PARAMETROS_INICIALES))
    for (const f of data || []) (p as unknown as Record<string, unknown>)[f.clave] = f.valor
    return p
}

/** Último día registrado de la planta antes de la fecha (para proponer los valores que casi no cambian). */
export async function ultimoDia(planta: PlantaProd, antesDe: string): Promise<DiaPlanta | null> {
    const { data, error } = await supabase.from('prod_dia_planta').select(`${COLS_DIA}, detalle`).eq('planta', planta).lt('fecha', antesDe).order('fecha', { ascending: false }).limit(1)
    if (error) throw new Error(mensajeError(error.message))
    return data?.[0] ? normalizarDia(data[0] as Record<string, unknown>) : null
}

export async function diaRegistrado(planta: PlantaProd, fecha: string): Promise<{ dia: DiaPlanta | null; paros: Paro[] }> {
    const activo = await hayActivo()
    let qp = supabase.from('prod_paros').select(COLS_PARO).eq('planta', planta).eq('fecha', fecha).order('id')
    if (activo) qp = qp.eq('activo', true)
    const [d, p] = await Promise.all([
        supabase.from('prod_dia_planta').select(`${COLS_DIA}, detalle, origen, registrado_por, updated_at`).eq('planta', planta).eq('fecha', fecha).maybeSingle(),
        qp,
    ])
    if (d.error) throw new Error(mensajeError(d.error.message))
    if (p.error) throw new Error(mensajeError(p.error.message))
    return { dia: d.data ? normalizarDia(d.data as Record<string, unknown>) : null, paros: (p.data || []).map(x => ({ ...x, minutos: Number(x.minutos) || 0 })) as Paro[] }
}

/**
 * Guarda el día de una planta y sus paros. Los paros que tenía ese día no se borran: quedan con activo = false.
 * Calcula los indicadores con las fórmulas del Excel y los minutos de pérdida con los paros.
 */
export async function guardarDia(dia: DiaPlanta, paros: Paro[], p: ParametrosProd, origen: 'app' | 'informe_turno', email: string | null): Promise<DiaPlanta> {
    const parosLimpios = paros.filter(x => (x.descripcion || '').trim() && Number(x.minutos) > 0).map(x => ({ ...x, fecha: dia.fecha, planta: dia.planta }))
    const calculado = conMinutosDeParos(calcularDia(dia, p), parosLimpios)
    const { error } = await supabase.from('prod_dia_planta').upsert({ ...calculado, origen, registrado_por: email, updated_at: new Date().toISOString() }, { onConflict: 'fecha,planta' })
    if (error) throw new Error(mensajeError(error.message))
    if (!(await hayActivo())) throw new Error('Falta ejecutar prod_paros_activo.sql en Supabase: los paros ya no se borran, se marcan como inactivos.')
    const baja = await supabase.from('prod_paros').update({ activo: false, desactivado_por: email, desactivado_at: new Date().toISOString() }).eq('fecha', dia.fecha).eq('planta', dia.planta).eq('activo', true)
    if (baja.error) throw new Error(mensajeError(baja.error.message))
    if (parosLimpios.length) {
        const ins = await supabase.from('prod_paros').insert(parosLimpios.map(x => ({
            fecha: x.fecha, planta: x.planta, proceso: x.proceso || null, familia: x.familia || null, modo_perdida: x.modo_perdida || null,
            equipo: x.equipo || null, descripcion: (x.descripcion || '').trim().toUpperCase(), minutos: Number(x.minutos) || 0,
            tipo: x.tipo || 'REFLEJADO', area_responsable: x.area_responsable || null, responsable: x.responsable || null, origen, registrado_por: email,
        })))
        if (ins.error) throw new Error(mensajeError(ins.error.message))
    }
    return calculado
}

/** Sugerencias del histórico de paros: familia, modo, equipo y área más usados para una descripción parecida. */
export async function catalogoParos(planta: PlantaProd): Promise<Paro[]> {
    const desde = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10)
    const activo = await hayActivo()
    return todas<Paro>((a, b) => {
        let q = supabase.from('prod_paros').select(COLS_PARO).eq('planta', planta).gte('fecha', desde).range(a, b)
        if (activo) q = q.eq('activo', true)
        return q as unknown as PromiseLike<{ data: Paro[] | null; error: { message: string } | null }>
    })
}

// ---------------------------------------------------------------------------
// Corrección manual de paros (pestaña Paros del Tablero de Control)
// Nada se borra: al editar, el paro anterior queda activo = false y se guarda uno nuevo con los cambios;
// al quitar, solo queda activo = false. Después se recalculan los minutos de pérdidas del día.
// ---------------------------------------------------------------------------

export type ParoEditable = Omit<Paro, 'id'> & { id?: number }

const filaParo = (x: ParoEditable, email: string | null) => ({
    fecha: x.fecha, planta: (x.planta || '').trim().toUpperCase(), proceso: x.proceso?.trim() || null, familia: x.familia?.trim().toUpperCase() || null,
    modo_perdida: x.modo_perdida?.trim() || null, equipo: x.equipo?.trim() || null, descripcion: (x.descripcion || '').trim().toUpperCase(),
    minutos: Number(x.minutos) || 0, tipo: (x.tipo || 'REFLEJADO').toUpperCase(), area_responsable: x.area_responsable?.trim() || null,
    responsable: x.responsable?.trim() || null, origen: 'app', registrado_por: email,
})

/** Vuelve a calcular los minutos de pérdidas del día (FUNCIONAL, INDUCIDO, EXPLOTACIÓN, AVERÍA) con sus paros activos. */
export async function recalcularPerdidasDia(fecha: string, planta: string) {
    const activo = await hayActivo()
    let q = supabase.from('prod_paros').select(COLS_PARO).eq('fecha', fecha).eq('planta', planta)
    if (activo) q = q.eq('activo', true)
    const { data, error } = await q
    if (error) throw new Error(mensajeError(error.message))
    const m = conMinutosDeParos({ fecha, planta } as DiaPlanta, (data || []) as Paro[])
    const r = await supabase.from('prod_dia_planta').update({
        min_funcional: m.min_funcional, min_inducido: m.min_inducido, min_explotacion: m.min_explotacion, min_averia: m.min_averia,
        min_averia_real: m.min_averia_real, paros_averia_real: m.paros_averia_real, updated_at: new Date().toISOString(),
    }).eq('fecha', fecha).eq('planta', planta)
    if (r.error) throw new Error(mensajeError(r.error.message))
}

async function exigirActivo() {
    if (!(await hayActivo())) throw new Error('Falta ejecutar prod_paros_activo.sql en Supabase: los paros no se borran, se marcan como inactivos.')
}

export async function agregarParo(x: ParoEditable, email: string | null): Promise<Paro> {
    if (!x.fecha || !x.planta || !(x.descripcion || '').trim()) throw new Error('El paro necesita fecha, planta y descripción.')
    const { data, error } = await supabase.from('prod_paros').insert(filaParo(x, email)).select(COLS_PARO).single()
    if (error) throw new Error(mensajeError(error.message))
    await recalcularPerdidasDia(x.fecha, filaParo(x, email).planta)
    return { ...(data as Paro), minutos: Number((data as Paro).minutos) || 0 }
}

export async function editarParo(anterior: Paro, nuevo: ParoEditable, email: string | null): Promise<Paro> {
    await exigirActivo()
    if (!nuevo.fecha || !nuevo.planta || !(nuevo.descripcion || '').trim()) throw new Error('El paro necesita fecha, planta y descripción.')
    const baja = await supabase.from('prod_paros').update({ activo: false, desactivado_por: email, desactivado_at: new Date().toISOString() }).eq('id', anterior.id!)
    if (baja.error) throw new Error(mensajeError(baja.error.message))
    const { data, error } = await supabase.from('prod_paros').insert(filaParo(nuevo, email)).select(COLS_PARO).single()
    if (error) throw new Error(mensajeError(error.message))
    await recalcularPerdidasDia(anterior.fecha, anterior.planta)
    if (nuevo.fecha !== anterior.fecha || filaParo(nuevo, email).planta !== anterior.planta) await recalcularPerdidasDia(nuevo.fecha, filaParo(nuevo, email).planta)
    return { ...(data as Paro), minutos: Number((data as Paro).minutos) || 0 }
}

export async function quitarParo(p: Paro, email: string | null) {
    await exigirActivo()
    const { error } = await supabase.from('prod_paros').update({ activo: false, desactivado_por: email, desactivado_at: new Date().toISOString() }).eq('id', p.id!)
    if (error) throw new Error(mensajeError(error.message))
    await recalcularPerdidasDia(p.fecha, p.planta)
}

/** Corrige varios paros de una vez (edición general): los anteriores quedan inactivos, se insertan las versiones
 *  nuevas y se recalculan las pérdidas de cada día afectado una sola vez. Nada se borra. */
export async function editarParos(cambios: { anterior: Paro; nuevo: ParoEditable }[], email: string | null): Promise<number> {
    if (!cambios.length) return 0
    await exigirActivo()
    for (const { nuevo } of cambios) if (!nuevo.fecha || !nuevo.planta || !(nuevo.descripcion || '').trim()) throw new Error('Cada paro necesita fecha, planta y descripción.')
    const dias = new Set<string>()
    for (let i = 0; i < cambios.length; i += 200) {
        const lote = cambios.slice(i, i + 200)
        // Primero la versión nueva y luego se desactiva la anterior: si algo falla no se pierde ningún paro
        const alta = await supabase.from('prod_paros').insert(lote.map(c => filaParo(c.nuevo, email)))
        if (alta.error) throw new Error(mensajeError(alta.error.message))
        const baja = await supabase.from('prod_paros').update({ activo: false, desactivado_por: email, desactivado_at: new Date().toISOString() }).in('id', lote.map(c => c.anterior.id!))
        if (baja.error) throw new Error(mensajeError(baja.error.message))
        for (const c of lote) { dias.add(`${c.anterior.fecha}|${c.anterior.planta}`); dias.add(`${c.nuevo.fecha}|${filaParo(c.nuevo, email).planta}`) }
    }
    for (const d of dias) { const [f, p] = d.split('|'); await recalcularPerdidasDia(f, p) }
    return cambios.length
}
