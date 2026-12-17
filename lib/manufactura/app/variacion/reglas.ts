// Copia de lib/variacion/reglas.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
// Variación de manufactura (15/12/2026): de qué movimientos de SAP sale cada concepto del Excel "Variación 2026".
// Validado contra el Excel de ago a nov 2026. Salidas (InventoryGenExits) restan; entradas (InventoryGenEntries) suman.
// No se cuentan las emisiones y recibos de producción.

export const PLANTAS_VAR = ['MS', 'MBL', 'CEFI', 'FV', 'RTM'] as const
export type PlantaVar = typeof PLANTAS_VAR[number]
export const NOMBRE_PLANTA_VAR: Record<PlantaVar, string> = { MS: 'Mármol Sintético', MBL: 'Muebles', CEFI: 'CEFI', FV: 'Fibra de Vidrio', RTM: 'RTM / Quarzstone' }
/** Bodega de materia prima de cada planta en SAP. */
export const BODEGA: Record<PlantaVar, string> = { FV: 'MP-03', MBL: 'MP-04', RTM: 'MP-05', MS: 'MP-10', CEFI: 'MP-12' }
const PLANTA_DE = Object.fromEntries(Object.entries(BODEGA).map(([p, b]) => [b, p])) as Record<string, PlantaVar>

export const CONCEPTOS_SAP = ['ajuste', 'destruccion', 'entregas'] as const
export type ConceptoSap = typeof CONCEPTOS_SAP[number]

const CTA_DESTRUCCION = ['61209510', '61203210', '61203225']
const CTA_INDIRECTOS = ['61209505', '61203205', '61203235']
const CTA_OTRAS_ENTREGAS = ['73451505', '51953005']
const CTA_AJUSTE = ['61209540', '61203220', '61203240']

/** Concepto de una línea según su cuenta. Lo que entra a la cuenta de indirectos cuenta como ajuste (así lo hace el Excel). */
export function conceptoDe(cuenta: string, tipo: 'salidas' | 'entradas'): ConceptoSap | null {
    if (CTA_AJUSTE.includes(cuenta)) return 'ajuste'
    if (CTA_DESTRUCCION.includes(cuenta)) return 'destruccion'
    if (CTA_INDIRECTOS.includes(cuenta)) return tipo === 'salidas' ? 'entregas' : 'ajuste'
    if (CTA_OTRAS_ENTREGAS.includes(cuenta) && tipo === 'salidas') return 'entregas'
    return null
}

export interface LineaSap { ItemCode?: string; ItemDescription?: string; Quantity?: number; LineTotal?: number; WarehouseCode?: string; AccountCode?: string }
export interface Agregado { planta: PlantaVar; concepto: ConceptoSap; item_code: string; item_name: string; cantidad: number; valor: number; movimientos: number }

/** Suma agregados iguales (misma planta, concepto y artículo). */
export function unir(listas: Agregado[][]): Agregado[] {
    const m = new Map<string, Agregado>()
    for (const a of listas.flat()) {
        const k = `${a.planta}|${a.concepto}|${a.item_code}`
        const x = m.get(k)
        if (!x) m.set(k, { ...a })
        else { x.cantidad += a.cantidad; x.valor += a.valor; x.movimientos += a.movimientos }
    }
    return [...m.values()]
}

export function agregar(lineas: LineaSap[], tipo: 'salidas' | 'entradas'): Agregado[] {
    const signo = tipo === 'salidas' ? -1 : 1
    const sueltos: Agregado[] = []
    for (const l of lineas) {
        const planta = PLANTA_DE[l.WarehouseCode || '']
        const concepto = conceptoDe(String(l.AccountCode || ''), tipo)
        if (!planta || !concepto) continue
        sueltos.push({
            planta, concepto, item_code: l.ItemCode || 'SIN CÓDIGO', item_name: l.ItemDescription || '',
            cantidad: signo * (Number(l.Quantity) || 0), valor: signo * (Number(l.LineTotal) || 0), movimientos: 1,
        })
    }
    return unir([sueltos])
}

const dosDig = (n: number) => String(n).padStart(2, '0')
export const ultimoDiaMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()
/** Tramos cortos del mes (las líneas de SAP vienen completas y pesan): hasta hoy si el mes está en curso. */
export function tramosMes(mes: string, hoy: string, dias = 3): { desde: string; hasta: string }[] {
    const fin = hoy.slice(0, 7) === mes ? Number(hoy.slice(8, 10)) : hoy.slice(0, 7) < mes ? 0 : ultimoDiaMes(mes)
    const r: { desde: string; hasta: string }[] = []
    for (let d = 1; d <= fin; d += dias) r.push({ desde: `${mes}-${dosDig(d)}`, hasta: `${mes}-${dosDig(Math.min(d + dias - 1, fin))}` })
    return r
}
