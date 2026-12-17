// Copia de lib/variacion/calculo.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import { CONCEPTOS_SAP, PLANTAS_VAR, type ConceptoSap, type PlantaVar } from './reglas'

// Cálculos de la hoja "Resumen" del Excel Variación. Los pesos llevan signo: negativo = pérdida o consumo.

export type ConceptoProd = 'piezas' | 'kg' | 'muebles' | 'metros'
export type ConceptoEmpresa = 'logistica' | 'id' | 'ventas' | 'contribucion'
export type Concepto = ConceptoSap | ConceptoProd | ConceptoEmpresa
export type PlantaOEmpresa = PlantaVar | 'EMPRESA'

export interface FilaVariacion {
    mes: string; planta: PlantaOEmpresa; concepto: Concepto
    valor_excel: number | null; valor_sap: number | null; sap_hasta: string | null; sap_consultado: string | null
    valor_manual: number | null; nota: string | null; actualizado_por?: string | null; updated_at?: string | null
}
/** Producción de la app por `mes|planta|concepto`. */
export type Produccion = Map<string, number>

export const NOMBRE_CONCEPTO: Record<Concepto, string> = {
    ajuste: 'Ajuste de inventario', destruccion: 'Destrucción', entregas: 'Entregas de indirectos',
    piezas: 'Piezas', kg: 'Kilos', muebles: 'Muebles', metros: 'Metros de enchape',
    logistica: 'Logística', id: 'I+D', ventas: 'Ventas proyectadas', contribucion: 'Contribución bruta est.',
}
/** Segunda unidad de cada planta (además de piezas) con la que el Excel divide los indirectos. */
export const UNIDADES: Record<PlantaVar, ConceptoProd[]> = { MS: ['piezas', 'kg'], MBL: ['piezas', 'muebles', 'metros'], CEFI: ['piezas', 'muebles', 'metros'], FV: ['piezas', 'kg'], RTM: ['piezas'] }
export const nombreUnidad = (c: ConceptoProd, p?: PlantaVar) => (c === 'kg' ? (p === 'FV' ? 'Kg vaciado' : 'Kg a CEDI') : NOMBRE_CONCEPTO[c])
export const SINGULAR: Record<ConceptoProd, string> = { piezas: 'pieza', kg: 'kg', muebles: 'mueble', metros: 'metro' }

// Contribución bruta estimada cuando solo se digitan las ventas (el Excel usa 63,9 %)
export const PCT_CONTRIBUCION = 0.639

const sumar = (xs: (number | null)[]): number | null => {
    const v = xs.filter((x): x is number => x != null)
    return v.length ? v.reduce((a, b) => a + b, 0) : null
}
const promedio = (xs: (number | null)[]): number | null => {
    const v = xs.filter((x): x is number => x != null && isFinite(x))
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

export type Medida = 'total' | Concepto | `ind_${ConceptoProd}` | 'empresa' | 'operativa'
export const esRazon = (m: Medida) => m.startsWith('ind_') || m === 'operativa'

export class Variacion {
    private filas = new Map<string, FilaVariacion>()
    constructor(filas: FilaVariacion[], private produccion: Produccion) {
        for (const f of filas) this.filas.set(`${f.mes}|${f.planta}|${f.concepto}`, f)
    }
    fila(mes: string, planta: PlantaOEmpresa, concepto: Concepto) { return this.filas.get(`${mes}|${planta}|${concepto}`) ?? null }
    app(mes: string, planta: PlantaOEmpresa, concepto: Concepto) { return this.produccion.get(`${mes}|${planta}|${concepto}`) ?? null }

    /** Valor sin lo escrito a mano: Excel si existe; si no, SAP o la producción de la app. */
    automatico(mes: string, planta: PlantaOEmpresa, concepto: Concepto): number | null {
        const f = this.fila(mes, planta, concepto)
        const base = f?.valor_excel ?? f?.valor_sap ?? this.app(mes, planta, concepto)
        if (base != null || concepto !== 'contribucion') return base
        const v = this.valor(mes, planta, 'ventas')
        return v == null ? null : v * PCT_CONTRIBUCION
    }
    /** Valor del mes: el escrito a mano manda; si no hay, el automático. */
    valor(mes: string, planta: PlantaOEmpresa, concepto: Concepto): number | null {
        return this.fila(mes, planta, concepto)?.valor_manual ?? this.automatico(mes, planta, concepto)
    }

    /** Medida de un mes para las plantas elegidas (empresa y operativa siempre son de toda la compañía). */
    mes(medida: Medida, mes: string, plantas: readonly PlantaVar[]): number | null {
        if (medida === 'total') return sumar(CONCEPTOS_SAP.map(c => this.mes(c, mes, plantas)))
        if (medida === 'logistica' || medida === 'id' || medida === 'ventas' || medida === 'contribucion') return this.valor(mes, 'EMPRESA', medida)
        if (medida === 'empresa') {
            // Igual que el Excel: solo cuando ya está el dato de Logística
            if (this.valor(mes, 'EMPRESA', 'logistica') == null) return null
            return sumar([this.mes('total', mes, PLANTAS_VAR), this.valor(mes, 'EMPRESA', 'logistica'), this.valor(mes, 'EMPRESA', 'id')])
        }
        if (medida === 'operativa' || medida.startsWith('ind_')) { const r = this.partes(medida, mes, plantas); return r ? r[0] / r[1] : null }
        return sumar(plantas.map(p => this.valor(mes, p, medida as Concepto)))
    }

    private partes(medida: Medida, mes: string, plantas: readonly PlantaVar[]): [number, number] | null {
        if (medida === 'operativa') {
            const v = this.mes('ventas', mes, plantas), c = this.mes('contribucion', mes, plantas), e = this.mes('empresa', mes, plantas)
            return v == null || c == null || e == null || v === c ? null : [e * 100, v - c]
        }
        const n = this.mes('entregas', mes, plantas), d = this.mes(medida.slice(4) as ConceptoProd, mes, plantas)
        return n == null || !d ? null : [n, d]
    }

    /** Promedio mensual del periodo; las razones ($ por pieza, % operativa) se calculan con las sumas. */
    periodo(medida: Medida, meses: string[], plantas: readonly PlantaVar[]): number | null {
        if (medida === 'total') return sumar(CONCEPTOS_SAP.map(c => this.periodo(c, meses, plantas)))
        if (esRazon(medida)) {
            const p = meses.map(m => this.partes(medida, m, plantas)).filter((x): x is [number, number] => !!x)
            return p.length ? p.reduce((a, x) => a + x[0], 0) / p.reduce((a, x) => a + x[1], 0) : null
        }
        return promedio(meses.map(m => this.mes(medida, m, plantas)))
    }

    /** Meta = promedio de 2025 (columna "prom-25" del Excel: promedio de los meses con dato). */
    meta(medida: Medida, plantas: readonly PlantaVar[]): number | null {
        if (medida === 'ventas' || medida === 'contribucion') return null
        if (medida === 'total') return sumar(CONCEPTOS_SAP.map(c => this.meta(c, plantas)))
        return promedio(Array.from({ length: 12 }, (_, i) => this.mes(medida, `2025-${String(i + 1).padStart(2, '0')}`, plantas)))
    }
}

/** Verde: igual o mejor que la meta; amarillo: hasta 10 % peor; rojo: más. En todas, más alto es mejor (los gastos van negativos). */
export function colorVariacion(v: number | null, meta: number | null) {
    if (v == null || meta == null) return '#7B8E90'
    if (v >= meta) return '#59a96a'
    return v >= meta - Math.abs(meta) * 0.1 ? '#deb841' : '#d14747'
}

// Gastos que siempre restan: si se escriben sin el signo, se guardan en negativo (como en el Excel)
const RESTAN: Concepto[] = ['destruccion', 'entregas', 'logistica', 'id']
/** Lee lo escrito en una casilla: vacío = null (vuelve al valor automático). */
export function leerValor(concepto: Concepto, texto: string): number | null {
    const t = texto.trim()
    if (t === '') return null
    const n = Number(t)
    if (!isFinite(n)) return null
    return n !== 0 && RESTAN.includes(concepto) ? -Math.abs(n) : n
}
