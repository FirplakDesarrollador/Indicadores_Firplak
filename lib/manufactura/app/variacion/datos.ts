// Copia de lib/variacion/datos.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import { supabase } from '@/lib/manufactura/client'
import { CONCEPTOS_SAP, PLANTAS_VAR, tramosMes, unir, type Agregado, type ConceptoSap } from './reglas'
import type { Concepto, FilaVariacion, PlantaOEmpresa, Produccion } from './calculo'

// Lectura y registro de la Variación (tablas de variacion.sql). Nada se borra.

// Mismos correos de puede_editar_variacion() en la base de datos, que es quien de verdad bloquea
const EDITORES = ['jakeline.chaverra', 'estiven.londono', 'coordinacioncalidad', 'hector.chinchilla', 'roberto.aguilar', 'juliana.ramirez', 'supervisorcalidad3', 'tatiana.sepulveda']
export const puedeEditarVariacion = (correo: string | null) => !!correo && EDITORES.some(e => correo.toLowerCase() === `${e}@firplak.com`)

const mensaje = (m: string) => {
    if (/variacion_(mensual|detalle)/.test(m) && /(does not exist|schema cache|not find)/i.test(m)) return 'Falta ejecutar variacion.sql en Supabase (y cargar el histórico).'
    if (/row-level security/i.test(m)) return 'Su usuario no tiene permiso para modificar la Variación.'
    return m
}
type Resp = PromiseLike<{ data: unknown; error: { message: string } | null }>
async function todas<T>(consulta: (a: number, b: number) => Resp): Promise<T[]> {
    const r: T[] = []
    for (let i = 0; ; i += 1000) {
        const { data, error } = await consulta(i, i + 999)
        if (error) throw new Error(mensaje(error.message))
        const d = (data || []) as T[]
        r.push(...d)
        if (d.length < 1000) return r
    }
}
const num = (v: unknown) => (v == null || v === '' ? null : Number(v))

export async function cargarVariacion(): Promise<FilaVariacion[]> {
    const f = await todas<Record<string, unknown>>((a, b) => supabase.from('variacion_mensual')
        .select('mes, planta, concepto, valor_excel, valor_sap, sap_hasta, sap_consultado, valor_manual, nota, actualizado_por, updated_at')
        .order('mes').order('planta').order('concepto').range(a, b))
    return f.map(x => ({ ...x, valor_excel: num(x.valor_excel), valor_sap: num(x.valor_sap), valor_manual: num(x.valor_manual) }) as unknown as FilaVariacion)
}

/** Piezas, kilos, muebles y metros por mes: de los días de Productividad (informe de turno y registro diario). */
export async function cargarProduccion(): Promise<Produccion> {
    const f = await todas<Record<string, string | number | null>>((a, b) => supabase.from('prod_dia_planta')
        .select('fecha, planta, real_piezas, kg_real, taladro:detalle->>taladro_total_muebles_dia, emp_fpk:detalle->>empaque_muebles_fpk, emp_t1:detalle->>empaque_muebles_turno_1, metros:detalle->>metros_lineales_enchape')
        .gte('fecha', '2025-01-01').order('fecha').order('planta').range(a, b))
    const m: Produccion = new Map()
    const mas = (k: string, v: number | null) => { if (v) m.set(k, (m.get(k) || 0) + v) }
    for (const d of f) {
        const k = `${String(d.fecha).slice(0, 7)}|${d.planta}`
        mas(`${k}|piezas`, num(d.real_piezas))
        if (d.planta === 'MS') mas(`${k}|kg`, num(d.kg_real))
        if (d.planta === 'MBL') mas(`${k}|muebles`, num(d.taladro))
        if (d.planta === 'CEFI') mas(`${k}|muebles`, (num(d.emp_fpk) || 0) + (num(d.emp_t1) || 0))
        if (d.planta === 'MBL' || d.planta === 'CEFI') mas(`${k}|metros`, num(d.metros))
    }
    return m
}

export interface FilaDetalle { mes: string; planta: string; concepto: ConceptoSap; item_code: string; item_name: string | null; cantidad: number; valor: number; movimientos: number }
export async function cargarDetalle(meses: string[]): Promise<FilaDetalle[]> {
    if (!meses.length) return []
    const f = await todas<FilaDetalle>((a, b) => supabase.from('variacion_detalle')
        .select('mes, planta, concepto, item_code, item_name, cantidad, valor, movimientos').eq('activo', true).in('mes', meses)
        .order('mes').order('planta').order('concepto').order('item_code').range(a, b))
    return f.map(x => ({ ...x, cantidad: Number(x.cantidad) || 0, valor: Number(x.valor) || 0 }))
}

/** Valor escrito a mano (null = vuelve al automático). */
export interface CambioManual { mes: string; planta: PlantaOEmpresa; concepto: Concepto; valor_manual: number | null; nota: string | null }
export async function guardarManuales(cambios: CambioManual[], correo: string | null) {
    if (!cambios.length) return
    const updated_at = new Date().toISOString()
    const { error } = await supabase.from('variacion_mensual').upsert(cambios.map(c => ({ ...c, actualizado_por: correo, updated_at })), { onConflict: 'mes,planta,concepto' })
    if (error) throw new Error(mensaje(error.message))
}

/** Consulta el mes en SAP por tramos cortos y guarda los totales y los artículos. No guarda nada si algún tramo falla. */
export async function traerDeSap(mes: string, hoy: string, correo: string | null, avance: (hecho: number, total: number) => void) {
    const tramos = tramosMes(mes, hoy)
    if (!tramos.length) throw new Error('Ese mes todavía no ha empezado')
    const tareas = tramos.flatMap(t => (['salidas', 'entradas'] as const).map(tipo => ({ ...t, tipo })))
    const partes: Agregado[][] = []
    let hecho = 0, sig = 0, falla: Error | null = null
    avance(0, tareas.length)
    const trabajar = async () => {
        while (sig < tareas.length && !falla) {
            const t = tareas[sig++]
            try {
                const { data } = await supabase.auth.getSession()
                const r = await fetch(`/api/sap/variacion?desde=${t.desde}&hasta=${t.hasta}&tipo=${t.tipo}`, { headers: { Authorization: `Bearer ${data.session?.access_token || ''}` }, cache: 'no-store' })
                const j = await r.json().catch(() => null)
                if (!r.ok || !Array.isArray(j?.agregados)) throw new Error(j?.error || `No se pudo consultar SAP (${r.status})`)
                partes.push(j.agregados)
                avance(++hecho, tareas.length)
            } catch (e) { falla = e as Error }
        }
    }
    await Promise.all([trabajar(), trabajar(), trabajar()])
    if (falla) throw falla

    const agregados = unir(partes)
    const carga = new Date().toISOString()
    const hasta = tramos[tramos.length - 1].hasta
    for (let i = 0; i < agregados.length; i += 500) {
        const { error } = await supabase.from('variacion_detalle').upsert(agregados.slice(i, i + 500).map(a => ({ ...a, mes, activo: true, carga })), { onConflict: 'mes,planta,concepto,item_code' })
        if (error) throw new Error(mensaje(error.message))
    }
    // Artículos que ya no vienen (movimientos corregidos en SAP): quedan inactivos, no se borran
    const { error: ei } = await supabase.from('variacion_detalle').update({ activo: false }).eq('mes', mes).lt('carga', carga)
    if (ei) throw new Error(mensaje(ei.message))
    const totales = PLANTAS_VAR.flatMap(planta => CONCEPTOS_SAP.map(concepto => ({
        mes, planta, concepto, sap_hasta: hasta, sap_consultado: carga, actualizado_por: correo, updated_at: carga,
        valor_sap: Math.round(agregados.filter(a => a.planta === planta && a.concepto === concepto).reduce((s, a) => s + a.valor, 0) * 100) / 100,
    })))
    const { error } = await supabase.from('variacion_mensual').upsert(totales, { onConflict: 'mes,planta,concepto' })
    if (error) throw new Error(mensaje(error.message))
    return { articulos: agregados.length, hasta }
}
