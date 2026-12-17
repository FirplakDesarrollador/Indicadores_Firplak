// Copia de lib/sistema-produccion/ausenciasSP.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
// Ausencias del Sistema de Producción: quién no se mide un día.
//  - Vacaciones: vista query_vacaciones de Talento Humano (por cédula = empleados.id). Solo las APROBADAS.
//    Las fechas vienen como texto en formatos mezclados ('2026-12-03' o '12/3/2026'); se normalizan a ISO.
//  - Inactividad manual: tabla sp_inactividad_persona (por nombre de la persona en las Reglas), rangos de días.
// Una persona ausente (vacaciones o inactividad) en una fecha no se le exige nada ese día y, para Entrenamiento
// Estandarizado, no cuenta en el % de su planta mientras esté ausente.

import { supabase } from '@/lib/manufactura/client'
import { supabaseTalentoHumano } from '@/lib/manufactura/clientTalentoHumano'

export type Rango = { desde: string; hasta: string; motivo?: string | null }

/** Normaliza una fecha de texto ('2026-12-03' o '12/3/2026' o '3/12/2026') a 'YYYY-MM-DD'. */
export function aIso(v: string | null | undefined): string | null {
    if (!v) return null
    const s = v.toString().trim()
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
    // M/D/YYYY (formato de query_vacaciones en inglés): mes primero
    const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    if (mdy) {
        const mes = mdy[1].padStart(2, '0'), dia = mdy[2].padStart(2, '0')
        return `${mdy[3]}-${mes}-${dia}`
    }
    return null
}

const enRango = (r: Rango, fecha: string) => !!r.desde && !!r.hasta && r.desde <= fecha && fecha <= r.hasta

// ---- Vacaciones (Talento Humano) ----
export type Vacaciones = { porCedula: Map<string, Rango[]>; error: string | null }

export async function cargarVacaciones(): Promise<Vacaciones> {
    const porCedula = new Map<string, Rango[]>()
    const { data, error } = await supabaseTalentoHumano
        .from('query_vacaciones')
        .select('Cedula, FechaInicial, FechaFinal, Aprobacion_Jefe')
    if (error) return { porCedula, error: error.message }
    ;(data || []).forEach((v: Record<string, unknown>) => {
        if (String(v.Aprobacion_Jefe || '').toLowerCase() !== 'aprobado') return
        const desde = aIso(v.FechaInicial as string), hasta = aIso(v.FechaFinal as string)
        if (!desde || !hasta) return
        const k = String(v.Cedula)
        if (!porCedula.has(k)) porCedula.set(k, [])
        porCedula.get(k)!.push({ desde, hasta: hasta >= desde ? hasta : desde })
    })
    return { porCedula, error: null }
}

/** ¿La cédula está de vacaciones aprobadas en la fecha dada? */
export function enVacaciones(vac: Map<string, Rango[]>, cedula: string | number, fecha: string): boolean {
    return (vac.get(String(cedula)) || []).some(r => enRango(r, fecha))
}

/** Cédulas de vacaciones en la fecha dada (para excluir en bloque). */
export function cedulasEnVacaciones(vac: Map<string, Rango[]>, fecha: string): Set<string> {
    const s = new Set<string>()
    vac.forEach((rs, ced) => { if (rs.some(r => enRango(r, fecha))) s.add(ced) })
    return s
}

// ---- Inactividad manual (tabla propia, por nombre de la persona en las Reglas) ----
const norm = (s: string | null | undefined) =>
    (s || '').toString().trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export type Inactividad = { porPersona: Map<string, Rango[]>; error: string | null }

export async function cargarInactividad(): Promise<Inactividad> {
    const porPersona = new Map<string, Rango[]>()
    const { data, error } = await supabase.from('sp_inactividad_persona').select('persona, desde, hasta, motivo')
    if (error) {
        const falta = /sp_inactividad_persona|relation|schema cache/i.test(error.message)
        return { porPersona, error: falta ? 'falta ejecutar sp_inactividad_persona.sql' : error.message }
    }
    ;(data || []).forEach((x: Record<string, unknown>) => {
        const k = norm(x.persona as string)
        if (!k) return
        if (!porPersona.has(k)) porPersona.set(k, [])
        porPersona.get(k)!.push({ desde: x.desde as string, hasta: x.hasta as string, motivo: (x.motivo as string) || null })
    })
    return { porPersona, error: null }
}

/** ¿La persona (por nombre) está inactiva manualmente en la fecha dada? */
export function inactivaEnFecha(inact: Map<string, Rango[]>, nombre: string, fecha: string): boolean {
    return (inact.get(norm(nombre)) || []).some(r => enRango(r, fecha))
}

// ---- Ausencia combinada (vacaciones + inactividad), para el cumplimiento por persona ----
export type AusentesSP = {
    ausente: (nombre: string, fecha: string) => boolean
    vacacionesError: string | null
    inactividadError: string | null
}

/**
 * Arma una sola función `ausente(nombre, fecha)`: la persona está ausente si está inactiva manualmente (por nombre)
 * o de vacaciones aprobadas (la cédula se busca por el nombre en empleados de Talento Humano). Si algo no se puede
 * cargar, `ausente` simplemente no marca esa fuente (sin falsos positivos) y el error queda informado.
 */
export async function cargarAusentesSP(): Promise<AusentesSP> {
    const [vac, inact, empRes] = await Promise.all([
        cargarVacaciones(),
        cargarInactividad(),
        supabaseTalentoHumano.from('empleados').select('id, nombreCompleto').eq('activo', true),
    ])
    // nombre normalizado → cédula (id) de empleados
    const cedulaDeNombre = new Map<string, string>()
    ;(empRes.data as { id: string | number; nombreCompleto: string }[] | null || []).forEach(e => {
        const k = norm(e.nombreCompleto)
        if (k && !cedulaDeNombre.has(k)) cedulaDeNombre.set(k, String(e.id))
    })
    const ausente = (nombre: string, fecha: string) => {
        if (inactivaEnFecha(inact.porPersona, nombre, fecha)) return true
        const ced = cedulaDeNombre.get(norm(nombre))
        return ced ? enVacaciones(vac.porCedula, ced, fecha) : false
    }
    return { ausente, vacacionesError: vac.error, inactividadError: inact.error }
}
