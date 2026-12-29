// Copia de lib/variacion/formato.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import type { PlantaVar } from './reglas'
import { NOMBRE_CONCEPTO, SINGULAR, nombreUnidad, type Concepto, type ConceptoProd, type Medida } from './calculo'

// Textos y formatos del tablero de Variación

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesCorto = (m: string, conAnio: boolean) => `${MESES[Number(m.slice(5, 7)) - 1].slice(0, 3)}${conAnio ? ` ${m.slice(2, 4)}` : ''}`
export const mesLargo = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`

export const ent = (n: number) => Math.round(n).toLocaleString('es-CO')
export const signo = (n: number) => (n < 0 ? '−' : '')
/** Pesos compactos: "−$7,6 M", "$352 mil". */
export function pesos(n: number | null | undefined, decimales = 1) {
    if (n == null) return '—'
    const a = Math.abs(n)
    if (a >= 1e6) return `${signo(n)}$${(a / 1e6).toLocaleString('es-CO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} M`
    if (a >= 1e5) return `${signo(n)}$${ent(a / 1e3)} mil`
    return `${signo(n)}$${ent(a)}`
}
export const pesosTotal = (n: number | null | undefined) => (n == null ? '—' : `${signo(n)}$${ent(Math.abs(n))}`)

export const esCantidad = (m: Medida) => m === 'piezas' || m === 'kg' || m === 'muebles' || m === 'metros'
export const conMeta = (m: Medida) => !esCantidad(m) && m !== 'ventas' && m !== 'contribucion'
export function texto(m: Medida, n: number | null | undefined) {
    if (n == null) return '—'
    if (m === 'operativa') return `${signo(n)}${Math.abs(n).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
    return esCantidad(m) ? ent(n) : pesos(n)
}

export function nombreMedida(m: Medida, p?: PlantaVar): string {
    if (m === 'total') return 'Variación total'
    if (m === 'empresa') return 'Variación empresa'
    if (m === 'operativa') return 'Variación operativa'
    if (m.startsWith('ind_')) return `Indirectos por ${SINGULAR[m.slice(4) as ConceptoProd]}`
    return esCantidad(m) ? nombreUnidad(m as ConceptoProd, p) : NOMBRE_CONCEPTO[m as Concepto]
}

export const AYUDA: Partial<Record<Medida, string>> = {
    total: 'Ajuste de inventario + destrucción + entregas de indirectos',
    ajuste: 'Ajuste de la materia prima directa en SAP (entradas menos salidas)',
    destruccion: 'Materia prima destruida, según SAP',
    entregas: 'Materiales indirectos entregados a la planta, según SAP',
    empresa: 'Variación de las plantas + Logística + I+D',
    operativa: 'Variación empresa ÷ (ventas proyectadas − contribución bruta estimada)',
}
