// Copia de lib/supervisores/datos.ts de la app de Manufactura (commit a42d8b6; sin cambios hasta 7fc1aec). Ver llm-wiki/proyectos/manufactura/supervisores.md.
import { supabase } from '@/lib/manufactura/client'
import { supabaseTalentoHumano } from '@/lib/manufactura/clientTalentoHumano'
import { resolveNombreCompleto } from '@/lib/manufactura/app/ficha-rcc/constants'
import { festivoEnDiaLaboral, festivosColombia } from '@/lib/manufactura/app/festivosColombia'
import { indicadoresFirplak, prodPlanta, promedio as promedioDias, type DiaPlanta, type ParametrosProd, type PlantaProd } from '@/lib/manufactura/app/productividad/calculo'
import { cargarActivas, cargarDias, cargarParametros } from '@/lib/manufactura/app/productividad/datos'
import { cargarPlantasSP, semanaDe } from '@/lib/manufactura/app/sistema-produccion/cumplimiento'
import { plantaSP, reglasVigentes, type VersionReglas } from '@/lib/manufactura/app/sistema-produccion/ejecuciones'
import { cargarAusentesSP, cargarVacaciones, cedulasEnVacaciones } from '@/lib/manufactura/app/sistema-produccion/ausenciasSP'
import { personasEE, supervisoresEE, type EmpleadoEE, type FilaHilu, type GrupoEE } from '@/lib/manufactura/app/sistema-produccion/entrenamientoEstandarizado'
import { completarReglas, nombreEnReglas, type ReglasSP } from '@/lib/manufactura/app/sistema-produccion/reglas'
import { Variacion } from '@/lib/manufactura/app/variacion/calculo'
import { cargarProduccion, cargarVariacion } from '@/lib/manufactura/app/variacion/datos'
import { pesosTotal } from '@/lib/manufactura/app/variacion/formato'
import { ultimoDiaMes, type PlantaVar } from '@/lib/manufactura/app/variacion/reglas'
import { pct, plantasDe, promedio, responsableHH, type Asignacion, type Config, type FilaValor, type Indicador, type Persona, type Pesos, type ResponsableHH, type ValoresApp } from './calculo'

// Lectura, cálculo y registro de los Indicadores Supervisores (tablas de supervisores.sql). Nada se borra.

// Mismos correos de puede_ver_supervisores() en la base de datos, que es quien de verdad bloquea
const AUTORIZADOS = ['jakeline.chaverra', 'estiven.londono', 'coordinacioncalidad', 'hector.chinchilla', 'roberto.aguilar', 'juliana.ramirez', 'supervisorcalidad3']
export const puedeVerSupervisores = (correo: string | null | undefined) => !!correo && AUTORIZADOS.some(a => correo.toLowerCase() === `${a}@firplak.com`)

const META_CALIDAD_FV = 0.35
// De febrero a mayo de 2026 casi no hay OPT en la app (10, 3, 0 y 4): no se puede calificar con 0 a quien no aparece
/** Quien responde por FV también responde por RTM: su nivel de servicio es 80 % FV + 20 % RTM (los demás indicadores, solo FV). */
const PONDERADAS: Record<string, [string, number][] | undefined> = { FV: [['FV', 0.8], ['RTM', 0.2]] }
/** Promedio ponderado; si una planta no tiene dato ese mes, cuenta solo la otra (el detalle lo dice). */
function ponderar(una: string, valor: (planta: string) => number | null | undefined): { valor: number | null; detalle: string } {
    const partes = (PONDERADAS[una] || [[una, 1] as [string, number]]).map(([planta, peso]) => ({ planta, peso, v: valor(planta) ?? null }))
    const con = partes.filter(x => x.v != null), base = con.reduce((s, x) => s + x.peso, 0)
    return {
        valor: base ? con.reduce((s, x) => s + x.v! * x.peso, 0) / base : null,
        detalle: partes.length < 2 ? '' : `. ${partes.map(x => `${x.planta} (${pct(x.peso)}): ${x.v == null ? 'sin dato' : pct(x.v, 1)}`).join('; ')}`,
    }
}
const OPT_INCOMPLETO = ['2026-02', '2026-03', '2026-04', '2026-05']
const mensaje = (m: string) => {
    if (/sup_(personas|plantas|hora_hora|pesos|valores)/.test(m) && /(does not exist|schema cache|not find)/i.test(m)) return 'Falta ejecutar supervisores.sql en Supabase (y cargar el histórico).'
    if (/row-level security/i.test(m)) return 'Su usuario no tiene permiso para los Indicadores Supervisores.'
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
const norm = (s: string | null | undefined) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.\s]+/g, ' ').trim()
/** Fecha local AAAA-MM-DD; también entiende "2/2/2026 11:53 AM" (mes/día/año). */
const fechaDe = (v: string | null | undefined) => {
    if (!v) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
    const d = new Date(v)
    return isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d)
}
const sumarDias = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function cargarConfig(): Promise<Config> {
    const [personas, asignaciones, horaHora, pesos, valores] = await Promise.all([
        todas<Persona>((a, b) => supabase.from('sup_personas').select('id, nombre, nombre_th, esquema, orden, activo').order('orden').range(a, b)),
        todas<Asignacion>((a, b) => supabase.from('sup_plantas').select('persona, desde, hasta, plantas').order('persona').order('desde').range(a, b)),
        todas<ResponsableHH>((a, b) => supabase.from('sup_hora_hora').select('persona, desde, responsable').order('persona').order('desde').range(a, b)),
        todas<Pesos>((a, b) => supabase.from('sup_pesos').select('esquema, desde, pesos').order('esquema').order('desde').range(a, b)),
        todas<Record<string, unknown>>((a, b) => supabase.from('sup_valores').select('persona, mes, indicador, valor_excel, peso_excel, valor_cierre, detalle_cierre, valor_manual, nota, actualizado_por')
            .order('persona').order('mes').order('indicador').range(a, b)),
    ])
    return {
        personas, asignaciones, horaHora, pesos,
        valores: valores.map(v => ({ ...v, valor_excel: num(v.valor_excel), peso_excel: num(v.peso_excel), valor_cierre: num(v.valor_cierre), valor_manual: num(v.valor_manual) }) as unknown as FilaValor),
    }
}

// ---------------------------------------------------------------- Fuentes de la app

interface Registro { quien: string; correo: string; fecha: string; nota: number | null; planta: string | null }
interface HiluFoto { supervisor: string; fecha: string; ee: number | null; operarios: number | null; en_l: number | null }
type FilaHiluFecha = FilaHilu & { fl_fecha_finalizacion_fase: string | null; fu_fecha_finalizacion_fase: string | null }
type EmpleadoFecha = EmpleadoEE & { primer_ingreso: string | null; correo_electronico: string | null }

export interface Fuentes {
    hoy: string
    ns: Map<string, { general: number | null; plantas: Map<string, number | null> }>
    calidad: Map<string, Record<string, number | null>>
    dias: DiaPlanta[]; activas: Map<string, string>; parametros: ParametrosProd | null
    variacion: Variacion | null
    horaHora: Registro[]; opt: Registro[]
    reglas: VersionReglas[]
    ausente: (nombre: string, fecha: string) => boolean
    empleados: EmpleadoFecha[]; hilu: FilaHiluFecha[]; fotos: HiluFoto[]; vacaciones: Set<string>
}

/** Ninguna fuente puede dejar la pantalla cargando: pasado el límite se sigue sin ella y queda el aviso. */
const LIMITE = 20000
export function conLimite<T>(p: Promise<T>, ms = LIMITE): Promise<T> {
    let t: ReturnType<typeof setTimeout>
    return Promise.race([p, new Promise<T>((_, no) => { t = setTimeout(() => no(new Error(`no respondió en ${ms / 1000} segundos`)), ms) })]).finally(() => clearTimeout(t))
}

async function bearer() { const { data } = await supabase.auth.getSession(); return { Authorization: `Bearer ${data.session?.access_token || ''}` } }

async function cargarNS(meses: string[], avisos: string[]): Promise<Fuentes['ns']> {
    const r: Fuentes['ns'] = new Map()
    const pendientes = [...meses]
    let falla: string | null = null
    const intentos = new Map<string, number>() // la conexión con la API de informes a veces falla: se reintenta una vez por mes
    const trabajar = async () => {
        while (pendientes.length && !falla) {
            const m = pendientes.shift()!
            try {
                const [res, j] = await conLimite(fetch(`/api/manufactura/supervisores/ns-plantas?anio=${Number(m.slice(0, 4))}&mes=${Number(m.slice(5, 7))}&page=1&pageSize=1`, { cache: 'no-store' }).then(async x => [x, await x.json().catch(() => null)] as const), 8000)
                if (!res.ok || !j?.summary) throw new Error(j?.error || `HTTP ${res.status}`)
                r.set(m, { general: num(j.summary.serviceLevel), plantas: new Map((j.summary.plants as { name: string; serviceLevel: number | null }[]).map(p => [plantaSP(p.name) || p.name, num(p.serviceLevel)])) })
            } catch (e) {
                const n = (intentos.get(m) || 0) + 1
                intentos.set(m, n)
                if (n > 1) falla = (e as Error).message
                else { await new Promise(listo => setTimeout(listo, 1500)); pendientes.push(m) }
            }
        }
    }
    await Promise.all([trabajar(), trabajar(), trabajar()])
    if (falla) avisos.push(`Nivel de servicio: ${falla}`)
    return r
}

/** Todas las fuentes. Si una falla, las demás siguen y queda el aviso. `mesesNS`: solo los que hacen falta (consulta externa). */
export async function cargarFuentes(hoy: string, anio: number, mesesNS: string[], faltan: (fuentes: string[]) => void = () => {}): Promise<{ fuentes: Fuentes; avisos: string[] }> {
    const avisos: string[] = []
    // El mes de una semana es el de su viernes: la primera semana de enero puede empezar en diciembre
    const desde = `${anio - 1}-12-25`
    const esperando = new Set<string>()
    const intentar = async <T,>(nombre: string, f: () => Promise<T>, vacio: T): Promise<T> => {
        esperando.add(nombre); faltan([...esperando])
        try { return await conLimite(f()) } catch (e) { avisos.push(`${nombre}: ${(e as Error).message}`); return vacio } finally { esperando.delete(nombre); faltan([...esperando]) }
    }
    await intentar('Plantas', cargarPlantasSP, undefined)
    const [ns, calidad, prod, variacion, hh, opt, reglas, ausente, th, fotos, usuarios] = await Promise.all([
        intentar('Nivel de servicio', () => cargarNS(mesesNS, avisos), new Map() as Fuentes['ns']),
        intentar('Calidad', async () => {
            // Portal: la calidad IFI general mezcla FV de SharePoint y aún no se migra (pendiente). Sin este dato, su peso se
            // reparte entre los demás indicadores, como hace la app cuando falta un valor.
            if (Date.now() > 0) throw new Error('pendiente: depende de SharePoint (calidad FV) y aún no está en el portal')
            const r = await fetch('/api/calidad/ifi-general?vista=anual', { headers: await bearer(), cache: 'no-store' })
            const j = await r.json().catch(() => null)
            if (!r.ok || !j?.success) throw new Error(j?.error || `HTTP ${r.status}`)
            return new Map((j.meses as { anio: number; mes: number; valores: Record<string, number | null> }[]).map(m => [`${m.anio}-${String(m.mes).padStart(2, '0')}`, m.valores]))
        }, new Map<string, Record<string, number | null>>()),
        intentar('Productividad', async () => { const [dias, activas, parametros] = await Promise.all([cargarDias({ desde: `${anio}-01-01` }), cargarActivas(), cargarParametros()]); return { dias, activas, parametros } },
            { dias: [] as DiaPlanta[], activas: new Map<string, string>(), parametros: null as ParametrosProd | null }),
        intentar('Variación', async () => { const [f, p] = await Promise.all([cargarVariacion(), cargarProduccion()]); return new Variacion(f, p) }, null as Variacion | null),
        intentar('Hora-Hora', () => todas<Record<string, string | null>>((a, b) => supabase.from('Hora_Hora').select('id, fecha, planta, creado_por, creado_por_email').gte('fecha', desde).order('fecha').order('id').range(a, b)), []),
        intentar('OPT', () => todas<Record<string, unknown>>((a, b) => supabase.from('OPT').select('"Created By", Created, Create_at, "Calificación"').range(a, b)), []),
        intentar('Reglas de medición', async () => {
            const { data, error } = await supabase.from('sp_reglas_versiones').select('vigente_desde, datos').order('vigente_desde')
            if (error) throw new Error(error.message)
            return ((data || []) as { vigente_desde: string; datos: ReglasSP }[]).map(x => ({ desde: x.vigente_desde, reglas: completarReglas(x.datos) }))
        }, [] as VersionReglas[]),
        intentar('Vacaciones', async () => {
            const a = await cargarAusentesSP()
            if (a.vacacionesError) avisos.push(`Vacaciones: ${a.vacacionesError}`)
            if (a.inactividadError) avisos.push(`Inactividad: ${a.inactividadError}`)
            return a.ausente
        }, () => false),
        intentar('HILU (Talento Humano)', async () => {
            const [empleados, hilu, vac] = await Promise.all([
                todas<EmpleadoFecha>((a, b) => supabaseTalentoHumano.from('empleados').select('id, nombreCompleto, cargo, planta, jefe, nivelCargo, activo, primer_ingreso, correo_electronico').eq('activo', true).order('id').range(a, b)),
                todas<FilaHiluFecha>((a, b) => supabaseTalentoHumano.from('query_hilu').select('cedula, fh_cargo, fh_completado, fi_completado, fl_completado, fu_completado, fl_fecha_finalizacion_fase, fu_fecha_finalizacion_fase').order('cedula').order('fh_id').range(a, b)),
                cargarVacaciones(),
            ])
            return { empleados, hilu, vacaciones: cedulasEnVacaciones(vac.porCedula, hoy) }
        }, { empleados: [] as EmpleadoFecha[], hilu: [] as FilaHiluFecha[], vacaciones: new Set<string>() }),
        intentar('HILU por semana', () => todas<HiluFoto>((a, b) => supabase.from('sp_ee_sup_semanal').select('supervisor, fecha, ee, operarios, en_l').order('fecha').order('supervisor').range(a, b)), []),
        intentar('Usuarios', () => todas<{ nombre: string | null; correo: string | null }>((a, b) => supabase.from('usuarios').select('id, nombre, correo').order('id').range(a, b)), []),
    ])
    const porCorreo = new Map<string, string>()
    for (const u of usuarios) if (u.correo && u.nombre) porCorreo.set(norm(u.correo), u.nombre)
    for (const e of th.empleados) if (e.correo_electronico && e.nombreCompleto) porCorreo.set(norm(e.correo_electronico), e.nombreCompleto)
    const persona = (s: unknown) => { const t = String(s || ''); return t.includes('@') ? porCorreo.get(norm(t)) || t : t }
    return {
        avisos,
        fuentes: {
            hoy, ns, calidad, ...prod, variacion, reglas, ausente, ...th, fotos,
            horaHora: hh.map(x => ({ quien: persona(x.creado_por || x.creado_por_email), correo: persona(x.creado_por_email), fecha: fechaDe(x.fecha), nota: null, planta: plantaSP(x.planta) })),
            opt: opt.map(x => ({ quien: persona(x['Created By'] || x.Created), correo: '', planta: null, fecha: fechaDe((x.Create_at || x.Created) as string), nota: num(x['Calificación']) })),
        },
    }
}

// ---------------------------------------------------------------- Cálculo

/** Semanas (lunes) cuyo viernes cae en el mes y ya pasó. */
const semanasDe = (mes: string, hoy: string) => {
    const r: string[] = []
    for (let d = 1; d <= ultimoDiaMes(mes); d++) {
        const f = `${mes}-${String(d).padStart(2, '0')}`
        if (new Date(`${f}T00:00:00Z`).getUTCDay() === 5 && f < hoy) r.push(sumarDias(f, -4))
    }
    return r
}
const dia = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`

/** Meta mensual del ajuste de inventario (ingreso positivo) de los supervisores, la misma del Excel. Las demás plantas usan el promedio de 2025. */
const META_AJUSTE: Record<string, number | undefined> = { MS: 3_897_000, MBL: 3_897_000, CEFI: 3_897_000 }

export function calcularApp(c: Config, f: Fuentes, meses: string[]): ValoresApp {
    const r: ValoresApp = new Map()
    const anios = [...new Set(meses.flatMap(m => [Number(m.slice(0, 4)) - 1, Number(m.slice(0, 4))]))]
    const festivos = new Set(anios.flatMap(a => festivosColombia(a)).filter(x => festivoEnDiaLaboral(x.fecha)).map(x => x.fecha))
    const semanaFestivo = new Set([...festivos].map(x => semanaDe(x).clave))
    const firplak = f.parametros ? indicadoresFirplak(f.dias, f.activas, f.parametros) : []

    // Los nombres llegan de varias formas ("Osnar Mejia", "Alejandro Vegas"): se llevan al completo una sola vez
    const nombres = [...new Set([...c.personas.map(p => p.nombre_th), ...c.horaHora.map(h => h.responsable)])]
    const memo = new Map<string, string>()
    // También las formas que ya reconoce el Sistema de Producción ("Henrry Estevez", "Jhony Ortiz")
    const enLista = { personas: { Supervisor: nombres } } as unknown as Pick<ReglasSP, 'personas'>
    const completo = (q: string) => { if (!memo.has(q)) memo.set(q, norm(ALIAS[norm(q)] || resolveNombreCompleto(nombreEnReglas(q, enLista), nombres))); return memo.get(q)! }
    const conocidos = new Set(nombres.map(norm))
    // Si el nombre escrito no es de nadie conocido, se usa el del correo con que se guardó (igual que el Sistema de Producción)
    const autor = (x: Registro) => { const k = completo(x.quien); return conocidos.has(k) || !x.correo ? k : conocidos.has(completo(x.correo)) ? completo(x.correo) : k }
    const agrupar = (filas: Registro[]) => { const m = new Map<string, Registro[]>(); for (const x of filas) { const k = autor(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x) } return m }
    const hh = agrupar(f.horaHora), opt = agrupar(f.opt)

    // Las ausencias se buscan con el nombre tal cual está en Talento Humano (algunos tienen espacios dobles)
    const comoTH = new Map(f.empleados.map(e => [norm(e.nombreCompleto), e.nombreCompleto || '']))
    /** Días hábiles de la semana en que la persona estaba (sin festivos, vacaciones ni inactividad) ÷ hábiles. */
    const disponible = (quien: string, lunes: string) => {
        const nombre = comoTH.get(norm(quien)) || quien
        const habiles = [0, 1, 2, 3, 4].map(i => sumarDias(lunes, i)).filter(d => !festivos.has(d))
        return habiles.length ? habiles.filter(d => !f.ausente(nombre, d)).length / habiles.length : 0
    }
    const enSemana = (filas: Registro[] | undefined, lunes: string) => (filas || []).filter(x => x.fecha >= lunes && x.fecha <= sumarDias(lunes, 6))

    const porSemanas = (nombre: string, lista: Map<string, Registro[]>, semanas: string[], herr: 'OPT', base: { semana: number; festivo: number }) => {
        const mias = lista.get(norm(nombre)), valores: number[] = [], partes: string[] = []
        for (const lunes of semanas) {
            const disp = disponible(nombre, lunes)
            if (!disp) { partes.push(`${dia(lunes)}: ausente`); continue }
            const fr = reglasVigentes(f.reglas, lunes)?.herramientas.find(h => h.codigo === herr)?.frecuencia?.Supervisor
            const [normal, conFestivo] = fr && fr.periodo !== 'mes' && fr.semana > 0 ? [fr.semana, fr.festivo ?? fr.semana] : [base.semana, base.festivo]
            const exigidos = Math.max(1, Math.round((semanaFestivo.has(semanaDe(lunes).clave) ? conFestivo : normal) * disp))
            const hechos = enSemana(mias, lunes).length
            valores.push(Math.min(1, hechos / exigidos))
            partes.push(`${dia(lunes)}: ${hechos} de ${exigidos}`)
        }
        return { valor: promedio(valores), texto: partes.join('; ') }
    }

    /**
     * Hora-Hora del mes: suman los del supervisor y los de la persona asignada, contra la meta del mes (4 semanas × 4 = 16).
     * La meta baja por festivos, por semanas en que ninguno de los dos estuvo y, en el mes en curso, por las semanas que faltan.
     */
    const horaHoraMes = (quienes: string[], mes: string, semanas: string[]) => {
        let exigidos = 0, tope = 0
        for (const lunes of semanas) {
            const fr = reglasVigentes(f.reglas, lunes)?.herramientas.find(h => h.codigo === 'AF')?.frecuencia?.Supervisor
            const [normal, conFestivo] = fr && fr.periodo !== 'mes' && fr.semana > 0 ? [fr.semana, fr.festivo ?? fr.semana] : [4, 3]
            exigidos += Math.round((semanaFestivo.has(semanaDe(lunes).clave) ? conFestivo : normal) * Math.max(...quienes.map(q => disponible(q, lunes))))
            tope = Math.max(tope, normal * 4)
        }
        const meta = Math.min(exigidos, tope)
        const cuentas = quienes.map(q => ({ q, n: (hh.get(norm(q)) || []).filter(x => x.fecha.startsWith(mes)).length }))
        const hechos = cuentas.reduce((s, x) => s + x.n, 0)
        return { valor: meta ? Math.min(1, hechos / meta) : null, detalle: `${hechos} hechos de ${meta} del mes. ${cuentas.map(x => `${x.q}: ${x.n}`).join('; ')}` }
    }

    const hiluMemo = new Map<string, GrupoEE[]>()
    const hiluAl = (corte: string) => {
        if (!hiluMemo.has(corte)) {
            const hasta = (x: string | null) => !!x && x.slice(0, 10) <= corte
            const vivo = corte >= f.hoy
            const filas = vivo ? f.hilu : f.hilu.map(h => ({ ...h, fl_completado: !!h.fl_completado && hasta(h.fl_fecha_finalizacion_fase), fu_completado: !!h.fu_completado && hasta(h.fu_fecha_finalizacion_fase) }))
            const gente = vivo ? f.empleados : f.empleados.filter(e => !e.primer_ingreso || e.primer_ingreso.slice(0, 10) <= corte)
            hiluMemo.set(corte, supervisoresEE(personasEE(gente, filas, vivo ? f.vacaciones : undefined)))
        }
        return hiluMemo.get(corte)!
    }
    const hilu = (nombre: string, mes: string): { valor: number; detalle: string } | null => {
        const fin = `${mes}-${String(ultimoDiaMes(mes)).padStart(2, '0')}`, n = norm(nombre)
        const foto = f.fotos.filter(x => norm(x.supervisor) === n && x.fecha <= fin && x.fecha > sumarDias(fin, -10) && x.ee != null).pop()
        if (foto && fin < f.hoy) return { valor: Number(foto.ee) / 100, detalle: `${foto.en_l} de ${foto.operarios} operarios en L o U (foto del ${dia(foto.fecha)})` }
        const g = hiluAl(fin < f.hoy ? fin : f.hoy).find(x => norm(x.nombre) === n)
        if (g?.ee == null) return null
        return { valor: g.ee / 100, detalle: `${g.enL} de ${g.operarios} operarios en L o U${fin < f.hoy ? `. Aproximado: personal actual con las fechas de HILU al ${dia(fin)}` : ' a hoy'}` }
    }

    for (const p of c.personas) for (const mes of meses) {
        const plantas = plantasDe(c.asignaciones, p.id, mes)
        if (!plantas) continue
        const poner = (i: Indicador, valor: number | null | undefined, detalle: string) => { if (valor != null && isFinite(valor)) r.set(`${p.id}|${mes}|${i}`, { valor, detalle }) }
        const una = plantas.length === 1 ? plantas[0] : null

        const ns = f.ns.get(mes)
        if (ns) {
            const x = una ? ponderar(una, pl => ns.plantas.get(pl)) : { valor: ns.general, detalle: '' }
            poner('ns', x.valor, (una ? 'Órdenes cerradas a tiempo de la planta' : 'Todas las plantas') + x.detalle)
        }

        if (f.parametros) {
            const v = una ? f.dias.filter(d => d.planta === (una as PlantaProd) && d.fecha.startsWith(mes)).map(d => prodPlanta(d, f.parametros!)) : firplak.filter(d => d.fecha.startsWith(mes)).map(d => d.prod)
            poner('productividad', promedioDias(v), `Promedio de ${v.filter(x => x != null).length} días${una ? '' : ' (plantas ponderadas)'}`)
        }
        if (una) {
            const q = f.calidad.get(mes)?.[una]
            if (q != null) poner('calidad', una === 'FV' ? q / META_CALIDAD_FV : q, una === 'FV' ? `${pct(q, 1)} de calidad ÷ meta de 35 %` : 'Promedio de la calidad diaria')
        }
        if (f.variacion) for (const i of ['ajuste', 'destruccion'] as const) {
            const v = f.variacion.mes(i, mes, plantas as PlantaVar[]), fija = i === 'ajuste' && una ? META_AJUSTE[una] : undefined, m = fija ?? f.variacion.meta(i, plantas as PlantaVar[])
            if (v != null && m != null) poner(i, v >= m ? 1 : 0, `${pesosTotal(v)} contra ${fija ? `la meta de ${pesosTotal(m)}` : `${pesosTotal(m)} (promedio de 2025)`}`)
        }
        if (p.esquema !== 'supervisor') continue

        const h = hilu(p.nombre_th, mes)
        if (h) poner('hilu', h.valor, h.detalle)

        const semanas = semanasDe(mes, f.hoy)
        const hayMes = (filas: Registro[]) => filas.some(x => x.fecha.startsWith(mes)) // sin registros de nadie: no hay con qué medir
        if (hayMes(f.horaHora)) {
            const x = horaHoraMes([...new Set([p.nombre_th, responsableHH(c, p, mes)])], mes, semanas)
            poner('hora_hora', x.valor, x.detalle)
            // Para verificar: quién registró los Hora-Hora de la planta ese mes, con el nombre tal cual quedó guardado
            const cuenta = new Map<string, number>()
            for (const y of f.horaHora) if (y.fecha.startsWith(mes) && y.planta && plantas.includes(y.planta)) cuenta.set(y.quien || 'Sin nombre', (cuenta.get(y.quien || 'Sin nombre') || 0) + 1)
            const v = r.get(`${p.id}|${mes}|hora_hora`)
            if (v) v.registros = [...cuenta].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} (${c})`).join(', ') || 'ninguno'
        }
        if (!OPT_INCOMPLETO.includes(mes) && hayMes(f.opt)) {
            const x = porSemanas(p.nombre_th, opt, semanas, 'OPT', { semana: 1, festivo: 1 })
            const notas = semanas.flatMap(s => enSemana(opt.get(norm(p.nombre_th)), s)).map(o => o.nota).filter((n): n is number => n != null)
            const q = promedio(notas)
            if (x.valor != null) poner('opt', q == null ? x.valor : (x.valor + q / 100) / 2, `Cumplimiento ${pct(x.valor)}${q == null ? '' : ` y calificación ${pct(q / 100)}`}. Semanas del ${x.texto}`)
        }
    }
    return r
}
// Formas de escribir que resolveNombreCompleto no alcanza a unir
const ALIAS: Record<string, string> = {
    'osnar mejia': 'Osnar Mejias Torrealba', 'osnar mejias': 'Osnar Mejias Torrealba', 'osnar mejias mejias': 'Osnar Mejias Torrealba',
    'dimer gonzalo vergara': 'Dimer Gonzalo Vergara Delgado',
}

// ---------------------------------------------------------------- Registro

const sello = (correo: string | null) => ({ actualizado_por: correo, updated_at: new Date().toISOString() })
async function guardar(tabla: string, filas: Record<string, unknown>[], onConflict: string) {
    if (!filas.length) return
    const { error } = await supabase.from(tabla).upsert(filas, { onConflict })
    if (error) throw new Error(mensaje(error.message))
}
export interface CambioValor { persona: string; mes: string; indicador: Indicador; valor_manual: number | null; nota: string | null }
export const guardarValores = (cambios: CambioValor[], correo: string | null) => guardar('sup_valores', cambios.map(c => ({ ...c, ...sello(correo) })), 'persona,mes,indicador')
/** Cerrar el mes: deja guardado lo calculado hoy, para que no cambie si después cambian los datos. */
export const cerrarMes = (filas: { persona: string; mes: string; indicador: Indicador; valor_cierre: number; detalle_cierre: string }[], correo: string | null) =>
    guardar('sup_valores', filas.map(f => ({ ...f, ...sello(correo) })), 'persona,mes,indicador')
export const guardarResponsable = (persona: string, desde: string, responsable: string, correo: string | null) => guardar('sup_hora_hora', [{ persona, desde, responsable, ...sello(correo) }], 'persona,desde')
export const guardarPesos = (esquema: string, desde: string, pesos: Partial<Record<Indicador, number>>, correo: string | null) => guardar('sup_pesos', [{ esquema, desde, pesos, ...sello(correo) }], 'esquema,desde')
export const guardarPlanta = (persona: string, desde: string, plantas: string[]) => guardar('sup_plantas', [{ persona, desde, hasta: null, plantas }], 'persona,desde')
export async function cargarEmpleados(): Promise<string[]> {
    const e = await todas<{ nombreCompleto: string | null }>((a, b) => supabaseTalentoHumano.from('empleados').select('id, nombreCompleto').eq('activo', true).order('nombreCompleto').range(a, b))
    return [...new Set(e.map(x => x.nombreCompleto?.trim()).filter((x): x is string => !!x))]
}
