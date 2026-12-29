// Copia de lib/supervisores/calculo.ts de la app de Manufactura (commit a42d8b6; sin cambios hasta 7fc1aec). Ver llm-wiki/proyectos/manufactura/supervisores.md.
// Indicadores Supervisores (15/12/2026): mismas reglas del Excel "RENDIMIENTO GLOBAL SUPERVISORES".
// Nota del mes = suma de (peso × cumplimiento) ÷ suma de los pesos con dato. Todo en fracción (0,85 = 85 %).

export type Indicador = 'ns' | 'productividad' | 'calidad' | 'ajuste' | 'destruccion' | 'hilu' | 'opt' | 'hora_hora' | 'entregas'
export const INDICADORES: { id: Indicador; nombre: string; corto: string; meta: number; ayuda: string }[] = [
    { id: 'ns', nombre: 'Nivel de servicio', corto: 'NS', meta: 0.9, ayuda: 'Órdenes de la planta cerradas a tiempo en el mes (Tablero de Control → Nivel de Servicio).' },
    { id: 'productividad', nombre: 'Productividad', corto: 'Product.', meta: 0.9, ayuda: 'Promedio de la productividad diaria de la planta (Tablero de Control → Productividad). Mármol se mide en kilos desde octubre de 2026.' },
    { id: 'calidad', nombre: 'Calidad', corto: 'Calidad', meta: 0.9, ayuda: 'Promedio de la calidad diaria de la planta (Calidad IFI). En Fibra se divide sobre la meta de 35 %.' },
    { id: 'ajuste', nombre: 'Ajuste de inventario', corto: 'Ajuste', meta: 1, ayuda: '100 % si el ajuste del mes (Variación) llega a la meta: ingreso positivo de $3.897.000 en MS y Muebles; en FV y en todas las plantas juntas, el promedio de 2025. Si no, 0 %.' },
    { id: 'destruccion', nombre: 'Destrucción', corto: 'Destruc.', meta: 1, ayuda: '100 % si la destrucción del mes no supera el promedio de 2025 de la planta (Variación); si no, 0 %. Un mes en $0 vale 100 %.' },
    { id: 'hilu', nombre: 'HILU (mínimo en L)', corto: 'HILU', meta: 0.75, ayuda: 'Operarios a cargo en nivel L o U al cierre del mes.' },
    { id: 'opt', nombre: 'OPT', corto: 'OPT', meta: 0.75, ayuda: 'Promedio entre el cumplimiento (una OPT por semana, hecha por el supervisor) y la calificación de esas OPT.' },
    { id: 'hora_hora', nombre: 'Hora-Hora', corto: 'Hora-Hora', meta: 0.9, ayuda: 'Hora-Hora hechos en el mes ÷ meta del mes (16; baja con festivos y ausencias). Suman los del supervisor y los de la persona asignada.' },
    { id: 'entregas', nombre: 'Entregas', corto: 'Entregas', meta: 0.9, ayuda: 'Solo se midió en enero y febrero de 2026 (Excel).' },
]
export const META_NOTA = 0.85
// Decisión 15/12/2026: a Osnar y a Dimer se les conserva la calificación del Excel de enero a septiembre, tal cual estaba
const NOTA_CONSERVADA: Record<string, string> = { osnar: '2026-09', vergara: '2026-09' }
export const defIndicador = (i: Indicador) => INDICADORES.find(x => x.id === i)!

export interface Persona { id: string; nombre: string; nombre_th: string; esquema: string; orden: number; activo: boolean }
export interface Asignacion { persona: string; desde: string; hasta: string | null; plantas: string[] }
export interface ResponsableHH { persona: string; desde: string; responsable: string }
export interface Pesos { esquema: string; desde: string; pesos: Partial<Record<Indicador, number>> }
export interface FilaValor {
    persona: string; mes: string; indicador: Indicador | 'total'
    valor_excel: number | null; peso_excel: number | null; valor_cierre: number | null; detalle_cierre: string | null
    valor_manual: number | null; nota: string | null; actualizado_por: string | null
}
export interface Config { personas: Persona[]; asignaciones: Asignacion[]; horaHora: ResponsableHH[]; pesos: Pesos[]; valores: FilaValor[] }
export interface ValorApp { valor: number | null; detalle: string; registros?: string }
/** Calculado por la app: `persona|mes|indicador`. */
export type ValoresApp = Map<string, ValorApp>
export type Origen = 'manual' | 'excel' | 'cierre' | 'app'
export interface Celda { valor: number | null; origen: Origen | null; detalle: string | null; peso: number; fila: FilaValor | null; app: ValorApp | null }

const vigente = <T extends { desde: string }>(filas: T[], mes: string): T | null =>
    filas.filter(f => f.desde <= mes).sort((a, b) => b.desde.localeCompare(a.desde))[0] ?? null

export const plantasDe = (asig: Asignacion[], persona: string, mes: string): string[] | null =>
    vigente(asig.filter(a => a.persona === persona && (!a.hasta || a.hasta >= mes)), mes)?.plantas ?? null
/** Recordatorio para quienes se miden con el promedio de 2025 y no con la meta que traía el Excel (decisión de diciembre de 2026). */
export const notaMetaAjuste = (plantas: string[] | null | undefined) => {
    const x = !plantas ? null : plantas.length > 1 ? ['$27.066.361', '$19.808.504'] : plantas[0] === 'FV' ? ['$1.112.566', '$1.200.000'] : null
    return x && `La meta del ajuste de inventario es el promedio de 2025 (${x[0]}). El Excel de supervisores usaba ${x[1]}.`
}

/** De quién se cuentan los Hora-Hora de la persona ese mes (sin asignación: los propios). */
export const responsableHH = (c: Config, p: Persona, mes: string) => vigente(c.horaHora.filter(h => h.persona === p.id), mes)?.responsable ?? p.nombre_th

export class Evaluacion {
    private filas = new Map<string, FilaValor>()
    private mesesConPeso = new Set<string>()
    constructor(readonly config: Config, readonly app: ValoresApp) {
        for (const f of config.valores) {
            this.filas.set(`${f.persona}|${f.mes}|${f.indicador}`, f)
            if (f.peso_excel != null) this.mesesConPeso.add(`${f.persona}|${f.mes}`)
        }
    }
    evaluada(p: Persona, mes: string) { return !!plantasDe(this.config.asignaciones, p.id, mes) }

    /** Peso del indicador: los meses que venían en el Excel conservan su peso; los demás, el vigente del esquema. */
    peso(p: Persona, mes: string, i: Indicador): number {
        if (this.mesesConPeso.has(`${p.id}|${mes}`)) return this.filas.get(`${p.id}|${mes}|${i}`)?.peso_excel ?? 0
        return vigente(this.config.pesos.filter(x => x.esquema === p.esquema), mes)?.pesos[i] ?? 0
    }
    celda(p: Persona, mes: string, i: Indicador): Celda {
        const fila = this.filas.get(`${p.id}|${mes}|${i}`) ?? null, app = this.app.get(`${p.id}|${mes}|${i}`) ?? null
        const peso = this.evaluada(p, mes) ? this.peso(p, mes, i) : 0
        if (!peso) return { valor: null, origen: null, detalle: null, peso: 0, fila, app }
        if (fila?.valor_manual != null) return { valor: fila.valor_manual, origen: 'manual', detalle: fila.nota, peso, fila, app }
        if (fila?.valor_excel != null) return { valor: fila.valor_excel, origen: 'excel', detalle: null, peso, fila, app }
        if (fila?.valor_cierre != null) return { valor: fila.valor_cierre, origen: 'cierre', detalle: fila.detalle_cierre, peso, fila, app }
        return { valor: app?.valor ?? null, origen: app?.valor != null ? 'app' : null, detalle: app?.detalle ?? null, peso, fila, app }
    }
    /** Nota del mes y cuánto del peso tiene dato (1 = completa). */
    nota(p: Persona, mes: string): { nota: number | null; cubierto: number } {
        if (this.notaConservada(p, mes)) return { nota: this.totalExcel(p, mes), cubierto: 1 }
        let suma = 0, pesos = 0, total = 0
        for (const { id } of INDICADORES) {
            const c = this.celda(p, mes, id)
            total += c.peso
            if (c.valor != null) { suma += c.peso * c.valor; pesos += c.peso }
        }
        return { nota: pesos ? suma / pesos : null, cubierto: total ? pesos / total : 0 }
    }
    /** El mes usa la calificación del Excel. Si alguien escribe a mano un indicador de ese mes, la nota se vuelve a calcular. */
    notaConservada(p: Persona, mes: string) {
        return mes <= (NOTA_CONSERVADA[p.id] ?? '') && this.totalExcel(p, mes) != null && !INDICADORES.some(i => this.filas.get(`${p.id}|${mes}|${i.id}`)?.valor_manual != null)
    }
    /** Total que traía el Excel (para comparar). */
    totalExcel(p: Persona, mes: string) { return this.filas.get(`${p.id}|${mes}|total`)?.valor_excel ?? null }

    periodo(p: Persona, meses: string[]): number | null { return promedio(meses.map(m => this.nota(p, m).nota)) }
    indicadorPeriodo(p: Persona, meses: string[], i: Indicador): number | null { return promedio(meses.map(m => this.celda(p, m, i).valor)) }
    /** Puntos de la nota que se pierden en promedio por el indicador: peso × (1 − cumplimiento). */
    puntosPerdidos(p: Persona, meses: string[], i: Indicador): number | null {
        return promedio(meses.map(m => { const c = this.celda(p, m, i); return c.valor == null ? null : c.peso * Math.max(0, 1 - c.valor) }))
    }
}

export const promedio = (xs: (number | null | undefined)[]): number | null => {
    const v = xs.filter((x): x is number => x != null && isFinite(x))
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}
/** Verde ≥ meta, amarillo hasta 10 puntos por debajo, rojo. */
export const colorNota = (v: number | null, meta: number) => (v == null ? '#94a3b8' : v >= meta - 1e-9 ? '#59a96a' : v >= meta - 0.1 ? '#deb841' : '#d14747')
export const pct = (v: number | null | undefined, d = 0) => (v == null ? '—' : `${(v * 100).toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d })}\u00a0%`)
