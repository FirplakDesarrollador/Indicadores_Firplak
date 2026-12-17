// Copia de lib/sistema-produccion/entrenamientoEstandarizado.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
// Entrenamiento Estandarizado (EE) del Sistema de Producción, por planta:
//   EE = % de OPERARIOS ACTIVOS de la planta cuyo ciclo HILU de su cargo actual está en L o U.
// El ciclo HILU (H→I→L→U) es acumulativo y el mínimo exigido es L. Por persona: L o U = 100 %, por debajo = 0 %.
//
// Fuente: base de Talento Humano.
//  - empleados: la planta real (p. ej. "Mármol Sintético"), el nivelCargo (Operario) y el jefe directo de cada persona.
//    La clave de la persona es empleados.id (es la cédula; empleados NO tiene columna "cedula").
//  - query_hilu: una fila por empleado-cargo con el avance de cada etapa (fh/fi/fl/fu_completado) y fh_cargo = el cargo
//    de ese registro; se une con empleados por query_hilu.cedula == empleados.id. El estado del CARGO ACTUAL de la
//    persona sale de la fila con fh_cargo == cargo (la de mayor avance si hay varias). En query_hilu la columna "planta"
//    dice "Produccion": NO sirve; la planta sale de empleados.
//
// La planta de empleados se lleva al código del Sistema de Producción (MS, FV…) con plantaSP; Calidad se junta en CALID.
// Es una foto del momento (HILU no guarda historia por fecha): cada semana se guarda la foto en sp_ee_semanal.

import { plantaSP } from './ejecuciones'
import { cargarPlantasSP, codigoPlantaSP, hoyIso, semanaDe } from './cumplimiento'
import { cargarVacaciones, cedulasEnVacaciones } from './ausenciasSP'
import { supabase } from '@/lib/manufactura/client'
import { supabaseTalentoHumano } from '@/lib/manufactura/clientTalentoHumano'

// Plantas que NO se miden por ahora (decisión del usuario): Moldes (Fabricación). Áreas no productivas quedan fuera
// porque plantaSP(...) devuelve null para ellas.
export const EE_PLANTAS_EXCLUIDAS = ['MOLD'] as const

// RTM (Superficies RTM): hoy Talento Humano no tiene a nadie en esa planta, por eso no aparece en el EE. No requiere lista
// manual: plantaSP() ya reconoce "Superficies RTM" / "RTM" (empieza por "superficie" o contiene "rtm"), así que cuando
// Talento Humano asigne operarios a esa planta, el EE de RTM saldrá solo en la próxima foto, sin tocar código.

export type EstadoHilu = 'U' | 'L' | 'I' | 'H' | 'Pendiente'
const RANK: Record<EstadoHilu, number> = { U: 4, L: 3, I: 2, H: 1, Pendiente: 0 }
/** L o U cumplen el mínimo exigido → 100 %. Por debajo → 0 %. */
export const cumpleHilu = (e: EstadoHilu) => e === 'L' || e === 'U'

export type EmpleadoEE = {
    id: number | string          // empleados.id = la cédula; une con query_hilu.cedula
    nombreCompleto: string | null
    cargo: string | null
    planta: string | null
    jefe: string | null
    nivelCargo: string | null
    activo?: boolean | null
}
export type FilaHilu = {
    cedula: number | string
    fh_cargo: string | null
    fh_completado: boolean | null
    fi_completado: boolean | null
    fl_completado: boolean | null
    fu_completado: boolean | null
}

const norm = (s: string | null | undefined) =>
    (s || '').toString().trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')
const esOperario = (nivel: string | null | undefined) => norm(nivel) === 'operario'

// Normaliza un cargo para compararlo: ignora tildes, mayúsculas, espacios y palabras conectoras (de, del, la…),
// para que "Asentador de fibra" ≈ "Asentador fibra".
const normCargo = (s: string | null | undefined) =>
    norm(s).replace(/\b(de|del|la|el|los|las|y)\b/g, ' ').replace(/\s+/g, ' ').trim()

// El cargo del empleado coincide con el fh_cargo de la HILU si son iguales (ignorando tildes/espacios/conectoras) o si
// uno es prefijo del otro en frontera de palabra: "Seccionadora" ≈ "Seccionadora CEFI", "Máquina láser" ≈ "Maquina
// láser ", "Asentador de fibra" ≈ "Asentador fibra". Así se empareja el cargo actual aunque la HILU le agregue el
// sufijo de planta/línea o le quite un conector (como lo hace el Power BI).
function cargoCoincide(cargoEmp: string | null, fhCargo: string | null | undefined): boolean {
    const a = normCargo(cargoEmp), b = normCargo(fhCargo)
    if (!a || !b) return false
    return a === b || b.startsWith(a + ' ') || a.startsWith(b + ' ')
}

/** Estado HILU de una fila. */
function estadoDeFila(f: FilaHilu): EstadoHilu {
    if (f.fu_completado) return 'U'
    if (f.fl_completado) return 'L'
    if (f.fi_completado) return 'I'
    if (f.fh_completado) return 'H'
    return 'Pendiente'
}

/** Estado del cargo ACTUAL de una persona: fila(s) de query_hilu con fh_cargo == cargo, la de mayor avance. */
export function estadoCargoActual(cargo: string | null, filas: FilaHilu[]): EstadoHilu {
    const delCargo = filas.filter(f => cargoCoincide(cargo, f.fh_cargo))
    if (!delCargo.length) return 'Pendiente'
    return delCargo.map(estadoDeFila).sort((a, b) => RANK[b] - RANK[a])[0]
}

export type PersonaEE = {
    cedula: string
    nombre: string
    cargo: string | null
    jefe: string | null
    planta: string        // código SP
    plantaNombre: string  // nombre original de la planta
    estado: EstadoHilu
    cumple: boolean       // L o U
}

/** Estado por persona, solo operarios activos de plantas que se miden. `ausentes` = cédulas que no se miden (vacaciones). */
export function personasEE(empleados: EmpleadoEE[], hilu: FilaHilu[], ausentes?: Set<string>): PersonaEE[] {
    const porCedula = new Map<string, FilaHilu[]>()
    hilu.forEach(f => {
        const k = String(f.cedula)
        if (!porCedula.has(k)) porCedula.set(k, [])
        porCedula.get(k)!.push(f)
    })
    const out: PersonaEE[] = []
    for (const e of empleados) {
        if (e.activo === false) continue
        if (!esOperario(e.nivelCargo)) continue
        if (ausentes && ausentes.has(String(e.id))) continue   // de vacaciones: no se mide
        const sp = plantaSP(e.planta)
        if (!sp) continue
        if ((EE_PLANTAS_EXCLUIDAS as readonly string[]).includes(sp)) continue
        const estado = estadoCargoActual(e.cargo, porCedula.get(String(e.id)) || [])
        out.push({
            cedula: String(e.id), nombre: e.nombreCompleto || '—', cargo: e.cargo, jefe: e.jefe,
            planta: sp, plantaNombre: e.planta || '', estado, cumple: cumpleHilu(estado),
        })
    }
    return out
}

export type EEPlanta = {
    planta: string       // código SP
    operarios: number
    enL: number          // operarios en L o U
    ee: number | null    // % (null si la planta no tiene operarios)
}

/** % de EE por planta a partir de las personas ya calculadas. */
export function plantasEE(personas: PersonaEE[]): EEPlanta[] {
    const m = new Map<string, { operarios: number; enL: number }>()
    personas.forEach(p => {
        if (!m.has(p.planta)) m.set(p.planta, { operarios: 0, enL: 0 })
        const x = m.get(p.planta)!
        x.operarios += 1
        if (p.cumple) x.enL += 1
    })
    return [...m.entries()]
        .map(([planta, x]) => ({ planta, operarios: x.operarios, enL: x.enL, ee: x.operarios ? (x.enL / x.operarios) * 100 : null }))
        .sort((a, b) => a.planta.localeCompare(b.planta))
}

/** % de EE por planta = operarios en L o U ÷ operarios de la planta. */
export function entrenamientoEstandarizadoPorPlanta(empleados: EmpleadoEE[], hilu: FilaHilu[]): EEPlanta[] {
    return plantasEE(personasEE(empleados, hilu))
}

// ---- Foto semanal (igual que sp_te_semanal) ----
export type EESemana = { semana: string; planta: string; fecha: string; ee: number | null; operarios: number | null; en_l: number | null; igualada?: boolean }

const SELECT_EMP = 'id, nombreCompleto, cargo, planta, jefe, nivelCargo, activo'
const SELECT_HILU = 'cedula, fh_cargo, fh_completado, fi_completado, fl_completado, fu_completado'

/** Trae todas las filas de una tabla de Talento Humano paginando (el PostgREST corta en 1000). */
async function traerTodo(tabla: string, select: string): Promise<{ filas: Record<string, unknown>[]; error: string | null }> {
    const filas: Record<string, unknown>[] = []
    for (let desde = 0; ; desde += 1000) {
        const { data, error } = await supabaseTalentoHumano.from(tabla).select(select).range(desde, desde + 999)
        if (error) return { filas, error: error.message }
        filas.push(...((data || []) as unknown as Record<string, unknown>[]))
        if (!data || data.length < 1000) break
    }
    return { filas, error: null }
}

/** Foto del EE por planta a la fecha dada (no guarda nada). La usan el tablero, el botón y la tarea de los domingos. */
export async function fotoEntrenamientoEstandarizado(hoy: string): Promise<{ actual: EESemana[]; errores: string[] }> {
    const errores: string[] = []
    await cargarPlantasSP()
    const [emp, hil, vac] = await Promise.all([
        supabaseTalentoHumano.from('empleados').select(SELECT_EMP).eq('activo', true),
        traerTodo('query_hilu', SELECT_HILU),
        cargarVacaciones(),
    ])
    if (emp.error) errores.push(`Entrenamiento Estandarizado · empleados: ${emp.error.message}`)
    if (hil.error) errores.push(`Entrenamiento Estandarizado · HILU: ${hil.error}`)
    if (vac.error) errores.push(`Entrenamiento Estandarizado · vacaciones: ${vac.error}`)
    if (emp.error || hil.error) return { actual: [], errores }
    const ausentes = cedulasEnVacaciones(vac.porCedula, hoy)
    const sm = semanaDe(hoy)
    const personas = personasEE((emp.data || []) as unknown as EmpleadoEE[], hil.filas as unknown as FilaHilu[], ausentes)
    const actual: EESemana[] = plantasEE(personas)
        .filter(x => x.ee !== null)
        .map(x => ({ semana: sm.clave, planta: x.planta, fecha: hoy, ee: x.ee, operarios: x.operarios, en_l: x.enL }))
    return { actual, errores }
}

// Foto del EE por SUPERVISOR (jefe directo de cada operario) a la fecha dada: el % de un supervisor es el de sus
// operarios directos (decisión 12/12/2026). No guarda nada; la usa el tablero para atribuir EE a cada supervisor.
export type EESupSemana = { semana: string; supervisor: string; fecha: string; ee: number | null; operarios: number | null; en_l: number | null }
export async function fotoSupervisoresEE(hoy: string): Promise<{ filas: EESupSemana[]; errores: string[] }> {
    const { personas, errores } = await detalleEntrenamientoEstandarizado()
    const sm = semanaDe(hoy)
    const filas = supervisoresEE(personas)
        .filter(s => s.ee != null && s.nombre && s.nombre !== 'Sin supervisor')
        .map(s => ({ semana: sm.clave, supervisor: s.nombre, fecha: hoy, ee: s.ee, operarios: s.operarios, en_l: s.enL }))
    return { filas, errores }
}

// Guarda la foto por supervisor de la semana en curso en sp_ee_sup_semanal y devuelve TODAS las semanas guardadas
// (congela la historia por persona). La usa el tablero (con sesión) y el cron de los domingos (vía sp_ee_sup_guardar).
export async function actualizarSupervisoresEE(): Promise<{ filas: EESupSemana[]; errores: string[]; guardadas: number }> {
    const { filas: actual, errores } = await fotoSupervisoresEE(hoyIso())
    if (errores.length) return { filas: [], errores, guardadas: 0 }
    // Solo lectura en el portal (D3): no se guarda la foto; la semana en curso se une abajo a lo guardado por la app.
    const up = { error: null as { message: string } | null }
    const todas = up.error ? null : await supabase.from('sp_ee_sup_semanal').select('semana, supervisor, fecha, ee, operarios, en_l')
    if (up.error || todas?.error) {
        const msg = (up.error || todas?.error)!.message
        errores.push(`Entrenamiento Estandarizado (supervisores): no se pudo guardar el histórico semanal (${/sp_ee_sup_semanal|relation|schema cache/i.test(msg) ? 'falta ejecutar sp_ee_sup_semanal.sql' : msg}); solo se muestra la semana en curso.`)
        return { filas: actual, errores, guardadas: 0 }
    }
    const num = (v: unknown) => (v == null ? null : Number(v))
    const unicas = new Map<string, EESupSemana>()
    ;((todas!.data || []) as EESupSemana[]).map(x => ({ ...x, ee: num(x.ee) }))
        .forEach(x => { const k = `${x.semana}|${x.supervisor}`; const y = unicas.get(k); if (!y || x.fecha >= y.fecha) unicas.set(k, x) })
    actual.forEach(x => { const k = `${x.semana}|${x.supervisor}`; const y = unicas.get(k); if (!y || x.fecha >= y.fecha) unicas.set(k, x) })
    return { filas: [...unicas.values()], errores, guardadas: 0 }
}

export async function actualizarEntrenamientoEstandarizado(): Promise<{ filas: EESemana[]; errores: string[]; guardadas: number }> {
    const { actual, errores } = await fotoEntrenamientoEstandarizado(hoyIso())
    if (errores.length) return { filas: [], errores, guardadas: 0 }
    // Solo lectura en el portal (D3): no se guarda la foto; la semana en curso se une abajo a lo guardado por la app.
    const up = { error: null as { message: string } | null }
    const todas = up.error ? null : await supabase.from('sp_ee_semanal').select('semana, planta, fecha, ee, operarios, en_l')
    if (up.error || todas?.error) {
        const msg = (up.error || todas?.error)!.message
        errores.push(`Entrenamiento Estandarizado: no se pudo guardar el histórico semanal (${/sp_ee_semanal|relation|schema cache/i.test(msg) ? 'falta ejecutar sp_ee_semanal.sql' : msg}); solo se muestra la semana en curso.`)
        return { filas: actual, errores, guardadas: 0 }
    }
    const num = (v: unknown) => (v == null ? null : Number(v))
    const unicas = new Map<string, EESemana>()
    ;((todas!.data || []) as EESemana[]).map(x => ({ ...x, planta: codigoPlantaSP(x.planta), ee: num(x.ee) }))
        .forEach(x => { const k = `${x.semana}|${x.planta}`; const y = unicas.get(k); if (!y || x.fecha >= y.fecha) unicas.set(k, x) })
    actual.forEach(x => { const k = `${x.semana}|${x.planta}`; const y = unicas.get(k); if (!y || x.fecha >= y.fecha) unicas.set(k, x) })
    return { filas: [...unicas.values()], errores, guardadas: 0 }
}

// ---- Agregaciones para la pantalla (persona → supervisor → jefe → director) ----

// Mapa jefe → plantas que promedia (confirmado por el usuario 2026-12-12). Moldes excluida por ahora.
export const EE_JEFE_PLANTAS: { jefe: string; plantas: string[] }[] = [
    { jefe: 'Juliana Ramírez', plantas: ['MBL', 'CEFI'] },
    { jefe: 'Jakeline Chaverra', plantas: ['MS', 'FV'] },
    { jefe: 'Ederson Estiven Londoño', plantas: ['CALID', 'RMOLD'] },
    { jefe: 'Carlos Mier', plantas: ['CEDI', 'ALM'] },
    { jefe: 'Roberto Aguilar', plantas: ['MTTO'] },
]

export type GrupoEE = { nombre: string; detalle?: string; operarios: number; enL: number; ee: number | null }

const pctDe = (op: number, l: number) => (op ? (l / op) * 100 : null)

/** % por supervisor (jefe directo del operario, campo `jefe`). */
export function supervisoresEE(personas: PersonaEE[]): GrupoEE[] {
    const m = new Map<string, { op: number; l: number; plantas: Set<string> }>()
    personas.forEach(p => {
        const k = p.jefe || 'Sin supervisor'
        if (!m.has(k)) m.set(k, { op: 0, l: 0, plantas: new Set() })
        const x = m.get(k)!; x.op += 1; if (p.cumple) x.l += 1; x.plantas.add(p.planta)
    })
    return [...m.entries()]
        .map(([nombre, x]) => ({ nombre, detalle: [...x.plantas].sort().join(', '), operarios: x.op, enL: x.l, ee: pctDe(x.op, x.l) }))
        .sort((a, b) => (b.ee ?? -1) - (a.ee ?? -1))
}

/** % por jefe/coordinador = promedio de los % de SUS plantas (cada planta pesa igual). */
export function jefesEE(porPlanta: EEPlanta[]): GrupoEE[] {
    const pct = new Map(porPlanta.map(x => [x.planta, x.ee]))
    const op = new Map(porPlanta.map(x => [x.planta, x.operarios]))
    const enL = new Map(porPlanta.map(x => [x.planta, x.enL]))
    return EE_JEFE_PLANTAS.map(j => {
        const pcts = j.plantas.map(p => pct.get(p)).filter((v): v is number => v != null)
        return {
            nombre: j.jefe, detalle: j.plantas.join(', '),
            operarios: j.plantas.reduce((a, p) => a + (op.get(p) || 0), 0),
            enL: j.plantas.reduce((a, p) => a + (enL.get(p) || 0), 0),
            ee: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
        }
    })
}

/** Director = promedio de los % de todas las plantas medidas (cada planta pesa igual). */
export function directorEE(porPlanta: EEPlanta[]): number | null {
    const pcts = porPlanta.map(x => x.ee).filter((v): v is number => v != null)
    return pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
}

/** Detalle por persona para la pantalla de EE (sin guardar nada). */
export async function detalleEntrenamientoEstandarizado(): Promise<{ personas: PersonaEE[]; errores: string[] }> {
    const errores: string[] = []
    await cargarPlantasSP()
    const [emp, hil, vac] = await Promise.all([
        supabaseTalentoHumano.from('empleados').select(SELECT_EMP).eq('activo', true),
        traerTodo('query_hilu', SELECT_HILU),
        cargarVacaciones(),
    ])
    if (emp.error) errores.push(`Entrenamiento Estandarizado · empleados: ${emp.error.message}`)
    if (hil.error) errores.push(`Entrenamiento Estandarizado · HILU: ${hil.error}`)
    if (vac.error) errores.push(`Entrenamiento Estandarizado · vacaciones: ${vac.error}`)
    if (emp.error || hil.error) return { personas: [], errores }
    const ausentes = cedulasEnVacaciones(vac.porCedula, hoyIso())
    return { personas: personasEE((emp.data || []) as unknown as EmpleadoEE[], hil.filas as unknown as FilaHilu[], ausentes), errores }
}
