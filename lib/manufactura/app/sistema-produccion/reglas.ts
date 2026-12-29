// Copia de lib/sistema-produccion/reglas.ts de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/indicadores-manufactura.md.
// Reglas de Medición del Sistema de Producción: a quién le aplica cada herramienta (por rol y por planta),
// metas, forma de cálculo y personas por rol. Un solo documento en Supabase (sp_reglas_medicion, clave 'reglas').
// Todos lo leen; solo los garantes del Sistema de Producción lo modifican (también lo exige la base de datos).
// Valores iniciales tomados del Excel "ILU CONSOLIDADO 1.xlsx" (hojas Lider, Supervisores, Jefes, % SUPERVISORES,
// % JEFES, LIDERES %, Herramienta y RRC).

import { PLANTAS_SP, codigoPlantaSP } from './cumplimiento'

export type EstadoRegla = 'aplica' | 'no_aplica' | 'formacion' | 'por_definir'
export const ESTADOS_REGLA: Record<EstadoRegla, { label: string; corto: string; clase: string; ayuda: string }> = {
    aplica: { label: 'Aplica', corto: 'Sí', clase: 'bg-[#59a96a] text-white border-[#59a96a]', ayuda: 'Se mide y cuenta en el cumplimiento' },
    no_aplica: { label: 'No aplica', corto: 'No', clase: 'bg-white text-slate-400 border-slate-200', ayuda: 'No se le exige' },
    formacion: { label: 'Solo formación', corto: 'Form.', clase: 'bg-[#7B8E90]/20 text-[#324354] border-[#7B8E90]/50', ayuda: 'Está en el plan de formación, pero no se mide en el cumplimiento' },
    por_definir: { label: 'Por definir', corto: '?', clase: 'bg-[#deb841]/25 text-[#7a5f0e] border-[#deb841]', ayuda: 'Pendiente que los garantes definan si aplica' },
}
export const ORDEN_ESTADOS: EstadoRegla[] = ['aplica', 'no_aplica', 'formacion', 'por_definir']

// Especialista del Sistema (27/11/2026): cargo con sus propias reglas, plantas y frecuencias (empieza sin herramientas)
export const ROLES_SP = ['Líder', 'Supervisor', 'Especialista', 'Jefe', 'Gerente'] as const
export type RolSP = typeof ROLES_SP[number]
// Nombre en pantalla de cada rol (la clave "Jefe" incluye a los coordinadores)
export const NOMBRE_ROL: Record<RolSP, { uno: string; varios: string; corto: string }> = {
    'Líder': { uno: 'Líder', varios: 'Líderes', corto: 'Líder' },
    'Supervisor': { uno: 'Supervisor', varios: 'Supervisores', corto: 'Supervisor' },
    'Jefe': { uno: 'Jefe o Coordinador', varios: 'Jefes y Coordinadores', corto: 'Jefe / Coord.' },
    'Gerente': { uno: 'Gerente', varios: 'Gerentes', corto: 'Gerente' },
    'Especialista': { uno: 'Especialista del Sistema', varios: 'Especialistas del Sistema', corto: 'Especialista' },
}
// Frecuencia mínima de una herramienta para un rol: `semana` es la cantidad por periodo (por semana, salvo
// periodo 'mes'); "festivo" = semanas con festivo (solo aplica a las semanales). Gerente: frecuencia mensual.
export type PeriodoFrecuencia = 'semana' | 'mes'
export type Frecuencia = { semana: number; festivo?: number | null; periodo?: PeriodoFrecuencia }

export type HerramientaRegla = {
    codigo: string; nombre: string
    fuente: string          // de dónde sale el dato hoy
    nota?: string
    roles: Record<RolSP, EstadoRegla>
    plantas: Record<string, EstadoRegla>
    frecuencia?: Partial<Record<RolSP, Frecuencia>>
}
export type ReglasSP = {
    metaIndividual: number           // herramienta, planta y persona
    limiteSuperior: number           // colectivo FIRPLAK
    limiteInferior: number
    calculo: string[]                // cómo se calcula (texto)
    herramientas: HerramientaRegla[]
    personas: Record<RolSP, string[]>
    // Plantas de cada persona (códigos de planta; vacía = por definir). Una persona puede tener varias: cuenta en cada
    // una de sus plantas (el indicador de cada planta promedia a todas sus personas). Antes era un solo código o
    // "TRANSVERSAL" (se lee como lista; "TRANSVERSAL" queda sin planta para que se definan las plantas).
    plantaPersona?: Record<string, string | string[]>
    // Personas ocultas: siguen en su rol (sus ejecuciones no salen como "sin reglas") pero no se miden ni se muestran
    // en el tablero. Va en la versión de las reglas: aplica desde la fecha elegida.
    ocultas?: string[]
}
/** ¿La persona está oculta en estas reglas? (sin tildes ni mayúsculas) */
export function personaOculta(reglas: Pick<ReglasSP, 'ocultas'> | null | undefined, nombre: string): boolean {
    const k = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
    return (reglas?.ocultas || []).some(o => k(o) === k(nombre))
}
// RRC: días con asistencia "Presente" en el módulo RRC contra la frecuencia de las reglas (por ahora solo asistencia;
// a futuro se medirá la robustez de la RRC y el cierre de los temas abiertos)
export const FUENTE_RRC = 'App · Asistencia RRC según la frecuencia (automático). A futuro: robustez de la RRC y cierre de temas abiertos'
// Herramientas que se miden en automático desde el historial de su módulo (lib/sistema-produccion/ejecuciones.ts)
export const FUENTES_AUTO: Record<string, string> = {
    AF: 'App · Historial Hora a Hora (automático)',
    OPT: 'App · Historial OPT Operativa (automático)',
    OPTS: 'App · Historial OPT Sistémica (automático)',
    BIT: 'App · Historial Bitácora (automático)',
    RRC: FUENTE_RRC,
    TE: 'App · HDT por planta (automático): 50 % Cobertura del puesto + 50 % Calidad de la HDT',
    EE: 'App · HILU de Talento Humano (automático): % de operarios en nivel L o U (HILU en L)',
}
export const TRANSVERSAL = 'TRANSVERSAL'
/** Plantas de una persona según las reglas (lista; acepta el formato viejo de un solo código). */
export function plantasDePersona(reglas: Pick<ReglasSP, 'plantaPersona'> | null | undefined, nombre: string): string[] {
    const v = reglas?.plantaPersona?.[nombre]
    const l = Array.isArray(v) ? v : v ? [v] : []
    return [...new Set(l.filter(p => p && p !== TRANSVERSAL).map(codigoPlantaSP))]
}

// Garantes del Sistema de Producción: únicos que pueden modificar las reglas
// (Estiven Londoño tiene dos correos: el del directorio y el que usa en la app)
export const GARANTES_SP = [
    { nombre: 'Héctor Chinchilla', correos: ['hector.chinchilla@firplak.com'] },
    { nombre: 'María Isabel Escobar', correos: ['supervisorcalidad3@firplak.com'] },
    { nombre: 'Estiven Londoño', correos: ['coordinacioncalidad@firplak.com', 'estiven.londono@firplak.com'] },
]
export const esGaranteSP = (email?: string | null) =>
    !!email && GARANTES_SP.some(g => g.correos.includes(email.trim().toLowerCase()))

// Plantas: 'A' aplica, '0' = 0 % en el Excel (se contaba en el promedio, pero hay que confirmar si aplica), 'N' sin dato
// (las marcas siguen el orden viejo de 11 plantas; las demás plantas quedan "Por definir")
const ORDEN_VIEJO = ['FV', 'MS', 'MBL', 'CEFI', 'CALID', 'MOLD', 'CEDI', 'ALM', 'MTTO', 'RMOLD', 'SG']
const plantas = (marcas: string): Record<string, EstadoRegla> => {
    const m: Record<string, EstadoRegla> = {}
    PLANTAS_SP.forEach(p => { m[p.value] = 'por_definir' })
    ORDEN_VIEJO.forEach((p, i) => { m[p] = marcas[i] === 'A' ? 'aplica' : 'por_definir' })
    return m
}
const roles = (l: EstadoRegla, s: EstadoRegla, j: EstadoRegla, g: EstadoRegla = 'no_aplica', e: EstadoRegla = 'no_aplica'): Record<RolSP, EstadoRegla> => ({ 'Líder': l, 'Supervisor': s, 'Jefe': j, 'Gerente': g, 'Especialista': e })

// Orden de las marcas: FV, MS, MBL, CEFI, CALID, MOLD, CEDI, ALM, MTTO, RMOLD, SG
export const REGLAS_INICIALES: ReglasSP = {
    metaIndividual: 90,
    limiteSuperior: 80,
    limiteInferior: 60,
    calculo: [
        'Cumplimiento = veces ejecutadas ÷ veces exigidas: cada persona debe hacer cada herramienta las veces de su frecuencia (por rol), y la app lo toma en automático del historial de cada módulo (ya no del agendamiento de OPT Sistémica).',
        'Cada semana vale su porcentaje; un mes o un año es el promedio de sus semanas.',
        'Meta individual (por herramienta, planta y persona): 90 %.',
        'Cumplimiento colectivo FIRPLAK: límite superior 80 % y límite inferior 60 % (gráficas por mes y de seguimiento).',
        'Frecuencia mínima por semana: Hora-Hora 4 por supervisor (3 en semanas con festivo); OPT Operativa 1 por supervisor; OPT Sistémica 1 por jefe o coordinador. Gerente: OPT Sistémica 1 por mes.',
        'Entrenamiento Estandarizado (HILU): cumplimiento = % de operarios en nivel L o U de la HILU (Talento Humano). La HILU es el ciclo de formación H→I→L→U (acumulativo); el mínimo exigido es L, así que por persona L o U = 100 % y por debajo = 0 %.',
        'Histórico: hasta la semana 43 de 2026 (del 24/10/2026) el cumplimiento general lo midió Estiven Londoño directamente en Excel; desde la semana siguiente la app lo calcula en automático desde cada módulo.',
        'Una planta marcada en 0 % se promediaba igual que las demás: por eso esas casillas quedan "Por definir" hasta que los garantes confirmen si aplica.',
    ],
    herramientas: [
        { codigo: 'TE', nombre: 'Trabajo Estandarizado', fuente: 'App · Agendamiento OPT Sistémica', roles: roles('aplica', 'aplica', 'aplica', 'aplica', 'aplica'), plantas: plantas('AAAAAAAA0AA') },
        { codigo: 'EE', nombre: 'Entrenamiento Estandarizado', fuente: 'App · HILU de Talento Humano (% de operarios en nivel L o U)', roles: roles('aplica', 'aplica', 'aplica', 'aplica', 'aplica'), plantas: plantas('AAAAAAAA0AA') },
        { codigo: 'AF', nombre: 'Hora-Hora / AF', fuente: 'App · Agendamiento OPT Sistémica', roles: roles('aplica', 'aplica', 'aplica', 'no_aplica', 'aplica'), plantas: plantas('AAAAA000000'), frecuencia: { 'Supervisor': { semana: 4, festivo: 3 }, 'Especialista': { semana: 2, festivo: 1 } } },
        { codigo: 'BIT', nombre: 'Bitácora', fuente: 'App · Agendamiento OPT Sistémica', nota: 'En el Excel todas las plantas estaban en 0 %.', roles: roles('aplica', 'aplica', 'aplica'), plantas: plantas('00000000000') },
        { codigo: 'GI', nombre: 'Gestión de Indicadores', fuente: 'App · Agendamiento OPT Sistémica', roles: roles('no_aplica', 'aplica', 'aplica'), plantas: plantas('AAAAAA00AA0') },
        { codigo: '5S', nombre: "5'S", fuente: 'Sin medición (solo plan de formación)', nota: 'Aparece en el plan de formación de supervisores y jefes, pero no en sus hojas de cumplimiento.', roles: roles('no_aplica', 'formacion', 'formacion'), plantas: plantas('NNNNNNNNNNN') },
        { codigo: 'RRC', nombre: 'Respuesta Rápida Calidad (RRC)', fuente: FUENTE_RRC, nota: 'Plantas según la asistencia RRC del Excel; Mantenimiento no aparece.', roles: roles('no_aplica', 'aplica', 'aplica', 'no_aplica', 'aplica'), plantas: plantas('AAA0A00A0A0'), frecuencia: { 'Especialista': { semana: 5, festivo: 4 } } },
        { codigo: 'OPT', nombre: 'OPT Operativa', fuente: 'App · Agendamiento OPT Sistémica', roles: roles('no_aplica', 'aplica', 'aplica', 'no_aplica', 'aplica'), plantas: plantas('0AAAA000000'), frecuencia: { 'Supervisor': { semana: 1, festivo: 1 }, 'Especialista': { semana: 1, festivo: 1 } } },
        { codigo: 'OPTS', nombre: 'OPT Sistémica', fuente: 'Solo histórico Excel ILU', roles: roles('no_aplica', 'no_aplica', 'aplica', 'aplica', 'aplica'), plantas: plantas('AAAAAA00AA0'), frecuencia: { 'Jefe': { semana: 1, festivo: 1 }, 'Gerente': { semana: 1, periodo: 'mes' }, 'Especialista': { semana: 5, festivo: 4 } } },
        { codigo: 'MA', nombre: 'Mantenimiento Autónomo', fuente: 'App · Agendamiento OPT Sistémica', nota: 'Existe en la app, pero no en el Excel ILU: sin regla definida.', roles: roles('por_definir', 'por_definir', 'por_definir'), plantas: plantas('NNNNNNNNNNN') },
        { codigo: 'BE', nombre: 'Bajas Estadísticas', fuente: 'App · Agendamiento OPT Sistémica', nota: 'Existe en la app, pero no en el Excel ILU: sin regla definida.', roles: roles('por_definir', 'por_definir', 'por_definir'), plantas: plantas('NNNNNNNNNNN') },
    ],
    // Nombres completos de la base de personal (Talento Humano). Juan David Montoya y Edisson Hernandez
    // no están activos en la base: quedan con su nombre del Excel y se marcan en pantalla.
    personas: {
        'Especialista': [
            'Maria Isabel Escobar Laurens',
        ],
        'Líder': [
            'Jhonny Rafael Ortiz Tovar',
            'Henry Jose Estevez del Prado',
            'Juan Camilo Vélez Serna',
            'Lina Osorio',
            'Yurany Andrea Ortiz Torres',
        ],
        'Supervisor': [
            'Juan David Ramirez Echeverri',
            'Osnar Mejias Torrealba',
            'Dimer Gonzalo Vergara Delgado',
            'Pedro Alejandro Vegas Sanchez',
            'Juan David Montoya',
            'Edisson Hernandez',
            'Alejandro Gonzalez Cano',
            'Santiago Londoño Agudelo',
            'Arley Guillermo Taborda Torres',
            'Jair Alejandro Alvarez Davila',
            'Brian Stiven Sánchez Hernández',
            'Jose Manuel Zambrano Serna',
            'Erica Isabel Marulanda Becerra',
        ],
        'Jefe': [
            'Ederson Estiven Londoño Alvarez',
            'Hector José Chinchilla Trigos',
            'Roberto Elías Aguilar Sierra',
            'Jakeline Chaverra Soto',
            'Juliana Ramirez Valencia',
            'Carlos Jose Mier Rodríguez',
            'Sara María Aguilar Sierra',
        ],
        // Gerentes: frecuencias propias (mensuales)
        'Gerente': [
            'Ismael Correa Restrepo',
        ],
    },
    // Planta de cada persona (Talento Humano cuando coincidió; Manufactura, Ingeniería e I+D+I = transversal)
    plantaPersona: {
        'Ederson Estiven Londoño Alvarez': TRANSVERSAL,
        'Jhonny Rafael Ortiz Tovar': 'MS',
        'Henry Jose Estevez del Prado': 'MS',
        'Juan Camilo Vélez Serna': 'CALIDAD',
        'Lina Osorio': 'RR MOLDES',
        'Yurany Andrea Ortiz Torres': 'MOLDES',
        'Juan David Ramirez Echeverri': 'FV',
        'Osnar Mejias Torrealba': 'MS',
        'Dimer Gonzalo Vergara Delgado': 'MS',
        'Pedro Alejandro Vegas Sanchez': 'MS',
        'Alejandro Gonzalez Cano': 'MBLES',
        'Santiago Londoño Agudelo': 'ALMACEN',
        'Arley Guillermo Taborda Torres': 'CEDI',
        'Maria Isabel Escobar Laurens': ['RMOLD', 'CALID'],
        'Jair Alejandro Alvarez Davila': 'CALIDAD',
        'Brian Stiven Sánchez Hernández': TRANSVERSAL,
        'Jose Manuel Zambrano Serna': TRANSVERSAL,
        'Erica Isabel Marulanda Becerra': 'SERVICIOS',
        'Hector José Chinchilla Trigos': TRANSVERSAL,
        'Roberto Elías Aguilar Sierra': 'MANTENIMIENTO',
        'Jakeline Chaverra Soto': TRANSVERSAL,
        'Juliana Ramirez Valencia': TRANSVERSAL,
        'Carlos Jose Mier Rodríguez': 'ALMACEN',
        'Sara María Aguilar Sierra': TRANSVERSAL,
        'Ismael Correa Restrepo': TRANSVERSAL,
    },
}

// Nombre corto del Excel → nombre completo de la base de personal (para reglas guardadas antes del cambio)
export const RENOMBRES_PERSONAS: Record<string, string> = {
    // Carolina Escobar en la app es Estiven Londoño (cambio de puesto sin cambio de correo)
    'Carolina Escobar': 'Ederson Estiven Londoño Alvarez',
    'Jhony Ortiz': 'Jhonny Rafael Ortiz Tovar',
    'Henrry Estevez': 'Henry Jose Estevez del Prado',
    'Camilo Velez': 'Juan Camilo Vélez Serna',
    'Yurany Ortiz': 'Yurany Andrea Ortiz Torres',
    'Juan David Ramirez': 'Juan David Ramirez Echeverri',
    'Osnar Mejia': 'Osnar Mejias Torrealba',
    'Dimer Vergara': 'Dimer Gonzalo Vergara Delgado',
    'Alejandro Vega': 'Pedro Alejandro Vegas Sanchez',
    'Alejandro Gonzalez': 'Alejandro Gonzalez Cano',
    'Santiago Londoño': 'Santiago Londoño Agudelo',
    'Arley Taborda': 'Arley Guillermo Taborda Torres',
    'Maria Escobar': 'Maria Isabel Escobar Laurens',
    'Jair Alvarez': 'Jair Alejandro Alvarez Davila',
    'Brian': 'Brian Stiven Sánchez Hernández',
    'Jose Zambrano': 'Jose Manuel Zambrano Serna',
    'Erika Marulanda': 'Erica Isabel Marulanda Becerra',
    'Hector Chinchilla': 'Hector José Chinchilla Trigos',
    'Roberto Aguilar': 'Roberto Elías Aguilar Sierra',
    'Jakeline Chaverra': 'Jakeline Chaverra Soto',
    'Juliana Ramirez': 'Juliana Ramirez Valencia',
    'Carlos Mier': 'Carlos Jose Mier Rodríguez',
    'Sara Aguilar': 'Sara María Aguilar Sierra',
}

/**
 * Nombre de una persona tal como está en las Reglas (nombre completo). El histórico del Excel usa nombres cortos
 * ("Osnar Mejia"): primero la tabla de renombres; si no, la persona de las reglas cuyo nombre contiene todas las
 * palabras ("mejia" ⊂ "mejias"), solo si hay una sola. Si no se reconoce, queda el nombre como venía.
 */
export function nombreEnReglas(nombre: string, reglas: Pick<ReglasSP, 'personas'>): string {
    const n = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.\s]+/g, ' ').trim()
    const k = n(nombre || '')
    if (!k) return nombre
    const ren = Object.entries(RENOMBRES_PERSONAS).find(([a]) => n(a) === k)
    if (ren) return ren[1]
    const todas = [...new Set(Object.values(reglas.personas || {}).flat())]
    const exacta = todas.find(p => n(p) === k)
    if (exacta) return exacta
    const pal = k.split(' ')
    const cand = todas.filter(p => { const w = n(p).split(' '); return pal.every(x => w.some(y => y.startsWith(x))) })
    return cand.length === 1 ? cand[0] : nombre
}

/** ¿Se mide y se muestra? Solo las personas de las Reglas de Medición (en algún rol) que no estén ocultas. */
export function personaVisibleSP(nombre: string, reglas: Pick<ReglasSP, 'personas' | 'ocultas'>): boolean {
    const n = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.\s]+/g, ' ').trim()
    const r = nombreEnReglas(nombre, reglas)
    const esta = Object.values(reglas.personas || {}).flat().some(p => n(p) === n(r))
    return esta && !personaOculta(reglas, r)
}

// Reglas del cálculo que aplica el código del tablero (lib/sistema-produccion/ejecuciones.ts, trabajoEstandarizado.ts y
// CumplimientoSPDashboard.tsx). No se editan en pantalla: si cambia el cálculo, se cambia aquí, para que lo que se lee
// en las Reglas sea siempre lo que se mide.
export const REGLAS_CALCULO_APP: { titulo: string; reglas: string[] }[] = [
    {
        titulo: 'Qué se exige',
        reglas: [
            'Solo se mide a las personas de la lista de cada rol en estas Reglas (y que no estén ocultas). Lo que haga alguien que no está en la lista no cuenta.',
            'A cada persona se le exige cada herramienta que esté en "Sí" para su rol y que tenga frecuencia. Cada vez exigida vale 1 si se hizo y 0 si no.',
            'La semana va de lunes a domingo. En semanas con festivo en día hábil se exige la frecuencia "con festivo" (ej. Hora-Hora 3 en vez de 4).',
            'La semana en curso se mide desde el lunes contra la frecuencia completa de la semana: el porcentaje sube a medida que se hacen.',
            'Herramientas diarias (frecuencia igual o mayor a los días hábiles, ej. Bitácora): cada día hábil es una vez exigida y dos registros el mismo día cuentan como uno.',
            'Frecuencia mensual (Gerente): los meses terminados exigen la frecuencia completa; el mes en curso solo cuenta lo ya hecho.',
            'Vacaciones e inactividad: una persona en vacaciones aprobadas (Talento Humano) o marcada como inactiva en "Disponibilidad de personas" no se mide los días que esté ausente.',
            'Proración por ausencia: si estuvo ausente parte de la semana, se le exige en proporción a los días hábiles disponibles (exigidas = frecuencia × días disponibles ÷ días hábiles, redondeado).',
            'Ausente toda la semana hábil (lun–vie): esa semana no se le mide nada, ni siquiera el Entrenamiento ni el Trabajo Estandarizado de su planta; la semana desaparece de su cumplimiento y no baja su promedio.',
        ],
    },
    {
        titulo: 'De dónde sale cada herramienta',
        reglas: [
            'Hora-Hora: historial del módulo Hora a Hora (quién la hizo, fecha y planta).',
            'OPT Operativa y OPT Sistémica: historial de cada módulo (quién la hizo, fecha y planta).',
            'Bitácora: un día por supervisor con al menos una actividad completada.',
            'RRC: cada día con asistencia "Presente" en el módulo RRC. Basta que asista una persona del proceso: ese día cuenta para todas las personas de ese proceso. Por ahora solo se mide la asistencia; a futuro, la robustez de la RRC y el cierre de temas abiertos.',
            'Trabajo Estandarizado: es por planta, no por persona. TE = 50 % cobertura del puesto (cargos de la planta en Talento Humano con HDT vigente) + 50 % calidad de las HDT vigentes. Planta con cargos y sin ninguna HDT: calidad 0. Se guarda una foto por semana (las HDT no guardan historia) y no entra cuando se mira a una persona.',
            'Entrenamiento Estandarizado (HILU): es el nivel de formación de la HILU (Talento Humano). EE = operarios activos en nivel L o U de la HILU ÷ operarios. El ciclo de la HILU es H→I→L→U (acumulativo, no se saltan pasos); el mínimo exigido es L, así que por persona L o U = 100 % (HILU en L) y por debajo = 0 %. Se toma el estado del cargo actual de cada operario y se guarda una foto por semana (la HILU no guarda historia por fecha). Solo cuenta a los operarios; Moldes queda fuera por ahora.',
            'Herramientas en "Sí" sin frecuencia o sin fuente automática en la app no entran en el cumplimiento; se avisan en amarillo debajo de esta tabla.',
        ],
    },
    {
        titulo: 'Hacer de más y recuperar',
        reglas: [
            'Hacer más de lo exigido en una semana no pasa de 100 %; lo que sobra no se pierde: recupera semanas atrasadas del mismo mes.',
            'Recuperación (es acumulativa): cada ejecución de más vale 0,5 y se abona a la semana atrasada más reciente del mismo mes, hasta completarla en 100 %; lo que aún sobre pasa a la siguiente semana atrasada hacia atrás. Ejemplo: una herramienta semanal, no realizada en las semanas 1, 2 y 3, y en la semana 4 realizada 4 veces. La semana 4 queda en 100 % y sobran 3 ejecuciones: 2 completan la semana 3 (100 %), 1 deja la semana 2 en 50 % y la semana 1 sigue en 0 %.',
            'Dónde SÍ aplica la recuperación: solo en las herramientas de frecuencia semanal — Hora-Hora, OPT, OPT Sistémica y RRC.',
            'Dónde NO aplica: en Bitácora (es diaria, se mide día a día); en frecuencias mensuales (la recuperación es entre semanas del mismo mes); en Entrenamiento Estandarizado (el nivel de la HILU no se recupera haciendo de más); y en Trabajo Estandarizado (es por planta, no una frecuencia por persona).',
        ],
    },
    {
        titulo: 'Cómo se suma',
        reglas: [
            'Semana: cada herramienta vale su porcentaje (ejecutadas ÷ exigidas; TE con su %) y todas pesan igual, así una herramienta diaria no pesa más que una semanal. La semana es el promedio de sus herramientas.',
            'Mes y año: promedio de sus semanas.',
            'Planta: cuenta a las personas de esa planta. Una persona con varias plantas cuenta en cada una, pero en el total FIRPLAK cuenta una sola vez. Solo se le exige en sus plantas donde la herramienta no esté en "No aplica"; si en todas está en "No aplica", no se le exige.',
            'Entrenamiento Estandarizado: el % de un supervisor es el de sus operarios directos; el de un jefe o coordinador es el promedio de sus plantas (cada planta pesa igual); y el del director el promedio de todas las plantas.',
            'Versiones: cada semana se mide con la versión de las Reglas vigente en esa fecha; un cambio aplica desde su fecha y no cambia las semanas anteriores.',
            'Histórico: hasta la semana 43 de 2026 (del 24/10/2026) el cumplimiento general lo midió Estiven Londoño directamente en Excel (por persona no separa herramientas); desde la semana siguiente lo calcula la app en automático.',
        ],
    },
    {
        titulo: 'Colores (semáforo)',
        reglas: [
            'Individual (herramienta, planta o persona): verde desde la meta individual, amarillo hasta 10 puntos por debajo y rojo más abajo.',
            'Colectivo FIRPLAK: verde desde el límite superior, amarillo entre el límite inferior y el superior, rojo por debajo del límite inferior.',
        ],
    },
]

// Reglas guardadas antes de que existiera un campo: se completan con los valores iniciales (por código de herramienta)
export function completarReglas(r: ReglasSP): ReglasSP {
    const ini = new Map(REGLAS_INICIALES.herramientas.map(h => [h.codigo, h]))
    const calculo = r.calculo.some(t => /Frecuencia/i.test(t)) ? r.calculo
        : [...r.calculo.slice(0, 4), ...REGLAS_INICIALES.calculo.filter(t => /Frecuencia/i.test(t)), ...r.calculo.slice(4)]
    const ren = (n: string) => RENOMBRES_PERSONAS[n] || n
    const personas = Object.fromEntries(Object.entries(r.personas).map(([rol, l]) => [rol, [...new Set((l || []).map(ren))]])) as ReglasSP['personas']
    for (const rol of ROLES_SP) if (!personas[rol]) personas[rol] = [...(REGLAS_INICIALES.personas[rol] || [])]
    const guardadas = Object.fromEntries(Object.entries(r.plantaPersona || {}).map(([n, p]) => [ren(n), p]))
    const juntas = { ...(REGLAS_INICIALES.plantaPersona || {}), ...guardadas }
    const plantaPersona: Record<string, string[]> = Object.fromEntries(Object.keys(juntas).map(n => [n, plantasDePersona({ plantaPersona: juntas }, n)]))
    // El primer texto decía que se medía con el agendamiento de OPT Sistémica; hoy se mide con el historial de cada módulo
    const calculoG0 = calculo.map(t => t === 'Cumplimiento = auditorías ejecutadas ÷ auditorías programadas (vencidas) en OPT Sistémica → Agendamiento.' ? 'Cumplimiento = veces ejecutadas ÷ veces exigidas: cada persona debe hacer cada herramienta las veces de su frecuencia (por rol), y la app lo toma en automático del historial de cada módulo (ya no del agendamiento de OPT Sistémica).' : t).map(t => t.replace(/OPT (\d+) por supervisor/, 'OPT Operativa $1 por supervisor'))
    const calculoG1 = calculoG0.map(t => /Frecuencia mínima por semana/.test(t) && !/Gerente/.test(t) ? `${t.replace(/\.$/, '')}. Gerente: OPT Sistémica 1 por mes.` : t)
    // Limpiar menciones casuales a Excel en textos guardados y dejar una sola nota histórica (con Estiven)
    const calculoG2 = calculoG1.map(t => {
        if (/PROMEDIO MENSUAL.*Excel ILU/.test(t)) return 'Cada semana vale su porcentaje; un mes o un año es el promedio de sus semanas.'
        if (/Hasta la semana del 24\/10\/2026 se usa el histórico del Excel ILU/.test(t)) return 'Histórico: hasta la semana 43 de 2026 (del 24/10/2026) el cumplimiento general lo midió Estiven Londoño directamente en Excel; desde la semana siguiente la app lo calcula en automático desde cada módulo.'
        if (/En el Excel, una planta con 0 %/.test(t)) return 'Una planta marcada en 0 % se promediaba igual que las demás: por eso esas casillas quedan "Por definir" hasta que los garantes confirmen si aplica.'
        // Texto viejo de EE (sin el paréntesis "(HILU)" o con "por planta, no por persona") → nueva redacción
        if (/^Entrenamiento Estandarizado:/.test(t) && /HILU|es por planta/.test(t)) return 'Entrenamiento Estandarizado (HILU): es el nivel de formación de la HILU (Talento Humano). EE = operarios activos en nivel L o U de la HILU ÷ operarios. El ciclo de la HILU es H→I→L→U (acumulativo, no se saltan pasos); el mínimo exigido es L, así que por persona L o U = 100 % (HILU en L) y por debajo = 0 %. Se toma el estado del cargo actual de cada operario y se guarda una foto por semana (la HILU no guarda historia por fecha). Solo cuenta a los operarios; Moldes queda fuera por ahora.'
        return t
    })
    // Asegurar la línea de Entrenamiento Estandarizado (HILU) en "Cómo se mide"
    const calculoG = calculoG2.some(t => /Entrenamiento Estandarizado \(HILU\)/.test(t)) ? calculoG2
        : (() => { const i = calculoG2.findIndex(t => /Frecuencia mínima por semana/.test(t)); const ee = 'Entrenamiento Estandarizado (HILU): cumplimiento = % de operarios en nivel L o U de la HILU (Talento Humano). La HILU es el ciclo de formación H→I→L→U (acumulativo); el mínimo exigido es L, así que por persona L o U = 100 % y por debajo = 0 %.'; return i < 0 ? [...calculoG2, ee] : [...calculoG2.slice(0, i + 1), ee, ...calculoG2.slice(i + 1)] })()
    const herramientas = r.herramientas.map(h => {
        const base = ini.get(h.codigo)
        const frecuencia = { ...(h.frecuencia || base?.frecuencia || {}) }
        ROLES_SP.forEach(rol => { if (!(rol in (r.personas || {})) && base?.frecuencia?.[rol] && !frecuencia[rol]) frecuencia[rol] = base.frecuencia[rol] })
        // Plantas: códigos viejos → nomenclatura; las plantas nuevas quedan "Por definir"
        const plantasH: Record<string, EstadoRegla> = {}
        Object.entries(h.plantas || {}).forEach(([k, v]) => { const c = codigoPlantaSP(k); if (!(c in plantasH) || k === c) plantasH[c] = v })
        PLANTAS_SP.forEach(p => { if (!plantasH[p.value]) plantasH[p.value] = 'por_definir' })
        const roles = { ...h.roles } as Record<RolSP, EstadoRegla>
        ROLES_SP.forEach(rol => { if (!roles[rol]) roles[rol] = base?.roles[rol] || 'no_aplica' })
        // EE y TE aplican a todos los niveles del Sistema de Producción, incluido el Gerente/Director (decisión 12/12/2026)
        if ((h.codigo === 'EE' || h.codigo === 'TE') && roles['Gerente'] !== 'aplica') roles['Gerente'] = 'aplica'
        return { ...h, nombre: h.codigo === 'OPT' ? 'OPT Operativa' : h.nombre, plantas: plantasH, roles, frecuencia, fuente: FUENTES_AUTO[h.codigo] || (h.codigo === 'RRC' && /Solo histórico/i.test(h.fuente) ? FUENTE_RRC : h.fuente) }
    })
    return { ...r, calculo: calculoG, personas, plantaPersona, herramientas }
}
