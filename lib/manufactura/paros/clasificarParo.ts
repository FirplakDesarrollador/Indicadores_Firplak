// Copia de lib/productividad/clasificarParo.ts de la app de Manufactura (commit 7fc1aec; sin cambios desde a42d8b6). Ver llm-wiki/proyectos/manufactura/paros.md.
import type { Paro } from '@/lib/manufactura/app/productividad/calculo'
import { EQUIPOS_POR_PLANTA } from './listasParos'

// Clasificación automática de paros (proceso, familia, modo de pérdida, equipo, área y responsable)
// a partir de la descripción, como se llenaba a mano BD_PAROS en el Excel:
// 1) misma descripción en el histórico de la planta → la clasificación más usada;
// 2) si no, la descripción más parecida (palabras en común) del histórico;
// 3) si no se parece a nada, reglas por palabras clave (avería, ausentismo, no calidad, lavado…).
// El equipo se toma del texto cuando nombra un equipo de la planta. Lo que ya viene lleno (proceso o familia
// del informe) no se cambia.

export type Clasificacion = Pick<Paro, 'proceso' | 'familia' | 'modo_perdida' | 'equipo' | 'area_responsable' | 'responsable'>
const CAMPOS = ['proceso', 'familia', 'modo_perdida', 'equipo', 'area_responsable', 'responsable'] as const

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
const VACIAS = new Set(['DE', 'DEL', 'EN', 'LA', 'EL', 'LOS', 'LAS', 'POR', 'CON', 'Y', 'A', 'AL', 'SE', 'PARA', 'UN', 'UNA', 'QUE', 'NO', 'SIN', 'LO', 'O'])
const raiz = (w: string) => (w.length > 4 ? w.replace(/(ES|S)$/, '') : w)
/** Palabras con significado de una descripción (sin tildes, números ni palabras vacías). */
export const palabras = (s: string) => new Set(sinTildes(s).replace(/\([^)]*\)/g, ' ').replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !VACIAS.has(w)).map(raiz))
const clave = (s: string) => [...palabras(s)].sort().join(' ')

/** Reglas por palabras clave, para descripciones que no se parecen a ninguna del histórico. */
const REGLAS: { si: RegExp; c: Partial<Clasificacion> }[] = [
    { si: /AVERI/, c: { familia: 'AVERIA', modo_perdida: 'AVERIA MAQUINA', area_responsable: 'MANTENIMIENTO' } },
    { si: /AUSENTISMO|AUSENCIA|INCAPACIDAD/, c: { familia: 'EXPLOTACION', modo_perdida: 'AUSENTISMO', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /NO CALIDAD|REPARACION|FISURAD|POROS|RAYAS|BURBUJA|DESPIQUE/, c: { familia: 'EXPLOTACION', modo_perdida: 'NO CALIDAD', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /LAVADO/, c: { familia: 'FUNCIONAL', modo_perdida: 'LAVADO DE MAQUINA', area_responsable: 'PRODUCCION' } },
    { si: /ALISTAMIENTO|PUESTA A PUNTO/, c: { familia: 'FUNCIONAL', modo_perdida: 'PUESTA A PUNTO DE MAQUINA', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /ALIMENTACION|ALMUERZO|PAUSA ACTIVA/, c: { familia: 'FUNCIONAL', modo_perdida: 'PARO PROGRAMADO', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /REUNION/, c: { familia: 'FUNCIONAL', modo_perdida: 'REUNION', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /LLENO|LLENA/, c: { familia: 'EXPLOTACION', modo_perdida: 'VELOCIDAD REDUCIDA', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /FALTA DE PERSONAL|PERSONAL/, c: { familia: 'EXPLOTACION', modo_perdida: 'FALTA DE PERSONAL', equipo: 'NO APLICA', area_responsable: 'PRODUCCION' } },
    { si: /ENERGIA|LUZ/, c: { familia: 'INDUCIDO', modo_perdida: 'FALTA SUMINISTRO ENERGÍA', equipo: 'NO APLICA', area_responsable: 'MANTENIMIENTO' } },
    { si: /MATERIA PRIMA|SUMINISTRO|MATERIAL/, c: { familia: 'INDUCIDO', modo_perdida: 'FALTA/ ERROR SUMINISTRO', equipo: 'NO APLICA', area_responsable: 'LOGISTICA' } },
]

/** Equipo de la planta nombrado en la descripción (si hay uno solo; "ULTRACASTER" sin número queda sin decidir). */
export function equipoEnTexto(planta: string, descripcion: string): string | null {
    const d = ` ${sinTildes(descripcion).replace(/[^A-Z0-9#]/g, ' ').replace(/\s+/g, ' ')} `
    const hallados = (EQUIPOS_POR_PLANTA[planta] || []).filter(e => e !== 'NO APLICA' && d.includes(` ${sinTildes(e).replace(/[^A-Z0-9#]/g, ' ').replace(/\s+/g, ' ').trim()} `))
    // Si uno contiene a otro (CABINA PINTURA vs CABINA PINTURA 1) se queda el más largo
    const unicos = hallados.filter(e => !hallados.some(o => o !== e && o.includes(e)))
    return unicos.length === 1 ? unicos[0] : null
}

type Grupo = { palabras: Set<string>; n: number; votos: Map<string, { n: number; c: Clasificacion; reciente: string }> }

/** Prepara el clasificador con el histórico de paros (de una o varias plantas). */
export function crearClasificador(historico: Paro[]) {
    // Lo reciente pesa más (la forma de clasificar cambia con el tiempo): el peso se reduce a la mitad cada 6 meses
    const ultima = historico.reduce((m, p) => (p.fecha > m ? p.fecha : m), '')
    const peso = (fecha: string) => Math.pow(0.5, Math.max(0, (Date.parse(ultima) - Date.parse(fecha)) / 86400000) / 182) || 0.01
    // Por planta: descripción normalizada → clasificaciones usadas (con cuántas veces y la fecha más reciente)
    const porPlanta = new Map<string, Map<string, Grupo>>()
    const responsablePorArea = new Map<string, Map<string, number>>()
    const procesoPorModo = new Map<string, Map<string, number>>()
    const sumar = (m: Map<string, Map<string, number>>, k: string, v: string, w: number) => { if (!m.has(k)) m.set(k, new Map()); const x = m.get(k)!; x.set(v, (x.get(v) || 0) + w) }
    const masPesado = (m: Map<string, number> | undefined) => (m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0][0] : null)
    for (const p of historico) {
        const pl = (p.planta || '').toUpperCase()
        if (!p.familia || !(p.descripcion || '').trim()) continue
        const k = clave(p.descripcion!)
        if (!k) continue
        if (!porPlanta.has(pl)) porPlanta.set(pl, new Map())
        const m = porPlanta.get(pl)!
        if (!m.has(k)) m.set(k, { palabras: palabras(p.descripcion!), n: 0, votos: new Map() })
        const g = m.get(k)!
        const c = Object.fromEntries(CAMPOS.map(f => [f, (p[f] || '').toString().trim() || null])) as Clasificacion
        const kc = JSON.stringify(c)
        const v = g.votos.get(kc)
        const w = peso(p.fecha)
        g.n += w
        g.votos.set(kc, { n: (v?.n || 0) + w, c, reciente: v && v.reciente > p.fecha ? v.reciente : p.fecha })
        if (p.area_responsable && p.responsable) sumar(responsablePorArea, `${pl}|${p.area_responsable.toUpperCase()}`, p.responsable.trim(), w * w)
        if (p.modo_perdida && p.proceso) sumar(procesoPorModo, `${pl}|${p.modo_perdida.trim().toUpperCase()}`, p.proceso.trim(), w)
    }
    const masVotada = (g: Grupo, proceso: string | null) => {
        const v = [...g.votos.values()]
        const mismos = proceso ? v.filter(x => (x.c.proceso || '').toUpperCase() === proceso.toUpperCase()) : []
        return (mismos.length ? mismos : v).sort((a, b) => b.n - a.n || b.reciente.localeCompare(a.reciente))[0].c
    }

    /** Completa los campos vacíos del paro. Devuelve solo lo que encontró. */
    return (planta: string, descripcion: string, dado: Partial<Clasificacion> = {}): Partial<Clasificacion> => {
        const pl = planta.toUpperCase()
        const m = porPlanta.get(pl)
        const p = palabras(descripcion)
        let base: Partial<Clasificacion> | null = null
        if (m && p.size) {
            const exacta = m.get(clave(descripcion))
            if (exacta) base = masVotada(exacta, dado.proceso ?? null)
            else {
                // La más parecida: palabras en común sobre palabras totales (empates: la más usada)
                let mejor: Grupo | null = null, puntaje = 0
                for (const g of m.values()) {
                    let comun = 0
                    for (const w of p) if (g.palabras.has(w)) comun++
                    if (!comun) continue
                    const s = comun / (p.size + g.palabras.size - comun)
                    if (s > puntaje || (s === puntaje && mejor && g.n > mejor.n)) { mejor = g; puntaje = s }
                }
                if (mejor && puntaje >= 0.4) base = masVotada(mejor, dado.proceso ?? null)
            }
        }
        const texto = sinTildes(descripcion)
        const regla = REGLAS.find(r => r.si.test(texto))?.c || {}
        // Si la descripción dice "avería" (u otra regla fuerte) y el parecido trae otra familia, manda la regla
        const r: Partial<Clasificacion> = { ...(base || {}) }
        if (!base || (regla.familia && base.familia !== regla.familia && /AVERI|AUSENTISMO|NO CALIDAD/.test(texto))) Object.assign(r, base ? { familia: regla.familia, modo_perdida: regla.modo_perdida, area_responsable: regla.area_responsable } : regla)
        const eq = equipoEnTexto(pl, descripcion)
        if (eq) r.equipo = eq
        if (!r.equipo && r.familia && r.familia !== 'AVERIA') r.equipo = 'NO APLICA'
        // Responsable: el que hoy responde por esa área en la planta (el más usado recientemente)
        const area = (dado.area_responsable || r.area_responsable || '').toUpperCase()
        if (area) r.responsable = masPesado(responsablePorArea.get(`${pl}|${area}`)) ?? r.responsable ?? null
        if (!r.proceso && r.modo_perdida) r.proceso = masPesado(procesoPorModo.get(`${pl}|${r.modo_perdida.toUpperCase()}`))
        // Lo que ya venía lleno no se toca
        for (const f of CAMPOS) if ((dado[f] || '').toString().trim()) delete r[f]
        for (const f of CAMPOS) if (r[f] == null) delete r[f]
        return r
    }
}

/** Llena los campos vacíos de una lista de paros con el clasificador. */
export function completarParos<T extends Paro>(paros: T[], clasificar: ReturnType<typeof crearClasificador>): T[] {
    return paros.map(p => ({ ...p, ...clasificar(p.planta, p.descripcion || '', p) }))
}

export const faltanCampos = (p: Paro) => CAMPOS.some(f => !(p[f] || '').toString().trim())
