'use client';

// Copia de components/sistema-produccion/CumplimientoSPDashboard.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/manufactura/sistema-produccion.md.
import { createPortal } from 'react-dom';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookOpenCheck, Eraser, Loader2, Maximize2, Minimize2, Ruler, X } from 'lucide-react';
import FiltroColumnaExcel, { type Orden } from '@/components/manufactura/sistema-produccion/FiltroColumnaExcel';
import {
    ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList, ReferenceLine
} from 'recharts';
import { supabase } from '@/lib/manufactura/client';
import { supabaseTalentoHumano } from '@/lib/manufactura/clientTalentoHumano';
import FiltroPbi from '@/components/manufactura/app/calidad/FiltroPbi';
import BuscadorPersona from '@/components/manufactura/sistema-produccion/BuscadorPersona';
import {
    HistoricoSP, META_SP, PLANTAS_SP, cargarPlantasSP, codigoPlantaSP,
    aliasPersonaSP, colorSemaforo, hoyIso, nombreHerramienta, nombrePlanta, promedio, semanaDe
} from '@/lib/manufactura/app/sistema-produccion/cumplimiento';
import { REGLAS_INICIALES, completarReglas, nombreEnReglas, personaVisibleSP, type ReglasSP, type RolSP } from '@/lib/manufactura/app/sistema-produccion/reglas';
import { calcularCuposVersiones, reglasVigentes, type Ejecucion, type VersionReglas } from '@/lib/manufactura/app/sistema-produccion/ejecuciones';
import { actualizarTrabajoEstandarizado, type TESemana } from '@/lib/manufactura/sistema-produccion/trabajoEstandarizado';
import { actualizarEntrenamientoEstandarizado, actualizarSupervisoresEE, EE_JEFE_PLANTAS, type EESemana, type EESupSemana } from '@/lib/manufactura/app/sistema-produccion/entrenamientoEstandarizado';
import { cargarAusentesSP } from '@/lib/manufactura/app/sistema-produccion/ausenciasSP';
import { resolveNombreCompleto } from '@/lib/manufactura/app/ficha-rcc/constants';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COLOR_META = '#3b8f50';
// Cumplimiento colectivo FIRPLAK (tarjetas y gráficas por mes / seguimiento): límites del BI SFPK
const LIM_SUP = 80;
const LIM_INF = 60;
const COLOR_LIM_INF = '#d14747';
const colorColectivo = (v: number | null | undefined) =>
    v === null || v === undefined ? '#cbd5e1' : v >= LIM_SUP ? '#59a96a' : v >= LIM_INF ? '#deb841' : '#d14747';
const SIN_PLANTA = 'Sin planta';
// ¿Las plantas de un registro (varias si la persona tiene varias) entran en las plantas elegidas?
const enPlantas = (suyas: string[], elegidas: string[]) => !elegidas.length || (suyas.length ? suyas.some(p => elegidas.includes(p)) : elegidas.includes(SIN_PLANTA));
const fechaLocal = (v: string | null | undefined) => {
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const d = new Date(v);
    if (isNaN(d.getTime())) return String(v).slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Semanas (lunes a lunes) desde `desdeIso` hasta la semana de `hoy`, con su clave ISO y su viernes
const semanasEntre = (desdeIso: string, hoy: string): { clave: string; viernes: string }[] => {
    const out: { clave: string; viernes: string }[] = [];
    if (!desdeIso || !hoy) return out;
    const sumar = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const lunesDe = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); const dia = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() - dia + 1); return d.toISOString().slice(0, 10); };
    const curClave = semanaDe(hoy).clave;
    let lunes = lunesDe(desdeIso);
    for (let i = 0; i < 160; i++) {
        const s = semanaDe(lunes);
        out.push({ clave: s.clave, viernes: s.viernes });
        if (s.clave >= curClave) break;
        lunes = sumar(lunes, 7);
    }
    return out;
};
// EE y TE no guardan historia por fecha: las semanas sin foto se igualan con la foto más reciente de cada planta
// (decisión 12/12/2026: "ponle los mismos que tenemos a hoy"). Solo rellena plantas que ya tienen al menos una foto.
function igualarSemanas<T extends { semana: string; planta: string; fecha: string }>(filas: T[], semanas: { clave: string; viernes: string }[]): T[] {
    if (!semanas.length) return filas;
    const porPlanta = new Map<string, T[]>();
    filas.forEach(f => { if (!porPlanta.has(f.planta)) porPlanta.set(f.planta, []); porPlanta.get(f.planta)!.push(f); });
    const out: T[] = [...filas];
    porPlanta.forEach(list => {
        const tiene = new Set(list.map(f => f.semana));
        const tpl = [...list].sort((a, b) => a.fecha.localeCompare(b.fecha))[list.length - 1];
        semanas.forEach(s => { if (!tiene.has(s.clave)) out.push({ ...tpl, semana: s.clave, fecha: s.viernes, igualada: true } as T); });
    });
    return out;
}
const rolTablero = (r: RolSP): Rol => (r === 'Gerente' ? 'Otro' : r);
const ROLES = ['Jefe', 'Supervisor', 'Líder', 'Especialista'] as const;

type Gran = 'dia' | 'semana' | 'mes' | 'anio';
type Rol = typeof ROLES[number] | 'Otro';

const norm = (s: string | null | undefined) =>
    String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const pct = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`);
const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
const rolDeCargo = (cargo: string | null | undefined): Rol => {
    const c = norm(cargo);
    if (c.includes('jefe') || c.includes('director') || c.includes('gerente')) return 'Jefe';
    if (c.includes('supervisor') || c.includes('coordinador')) return 'Supervisor';
    if (c.includes('lider')) return 'Líder';
    return 'Otro';
};

// Una observación: semana del histórico del Excel (valor ya calculado) o programación de la app (ejecutada o no)
interface Obs {
    fecha: string;      // día de la programación; en el histórico, el viernes de la semana
    semana: string;     // AAAA-Snn
    viernes: string;    // viernes de la semana (asigna mes y año, como el Excel)
    valor?: number;     // histórico
    ejec?: number;      // app: 1 ejecutada (o presente en la RRC), 0 no
    hist: boolean;
    grupo?: string;     // app: herramienta (AF, OPT, OPTS, BIT, RRC o TE)
    valorApp?: number;  // app: % ya calculado (Trabajo Estandarizado por planta: 50 % cobertura + 50 % calidad HDT)
    hechas?: number;    // app: ejecuciones reales (1 hecha, 0 no hecha o solo recuperada); las de más también cuentan
    soloConteo?: boolean; // app: ejecución de más: suma a lo hecho, no al cumplimiento (la semana no pasa de 100 %)
    recuperada?: boolean; // app: una vez no hecha a tiempo pero recuperada (parcial o total) con ejecuciones de más posteriores
    recuperadaN?: number; // app: cuántas de más se le abonaron a esta semana (cada una vale 0,5)
}

// Resumen por semana × herramienta de una persona (opción A: revisión de novedades una a una)
interface ResumenPersonaFila {
    clave: string;        // AAAA-Snn
    semana: string;       // Snn
    viernes: string;
    herrCod: string;      // AF, OPT, OPTS, BIT, RRC
    herr: string;         // nombre de la herramienta
    exigidas: number;
    ejec: number;         // suma de ejec (hechas = 1, recuperadas = 0,5…)
    hechas: number;       // ejecutadas a tiempo (no recuperadas)
    recuperadas: number;  // no hechas a tiempo pero recuperadas con una de más
    demas: number;        // ejecuciones de más (no suman al %)
    sinHacer: string[];   // fechas sin ejecutar y sin recuperar (las novedades)
    recuperadasF: string[]; // fechas recuperadas
    pct: number | null;
    porPlanta?: boolean;  // TE/EE: se mide por planta (no tiene exigidas/hechas), se atribuye a la persona responsable
    detalle?: string;     // TE/EE: el % por planta que compone la fila
}

// Asistencia a la Respuesta Rápida Calidad (módulo RRC): la calificación es presentes ÷ registros, como su ranking
interface AsistenciaRRC { fecha: string; responsable: string; estado: string }
// Proceso de la RRC → planta del Sistema de Producción (Diseño, Ingeniería y Manufactura no son planta)
const PLANTA_DE_PROCESO_RRC: Record<string, string> = {
    'marmol sintetico': 'MS', 'muebles': 'MBL', 'fibra de vidrio': 'FV', 'calidad': 'CALID', 'cefi': 'CEFI', 'mantenimiento': 'MTTO',
};
interface Empleado { nombreCompleto: string; correo_electronico: string | null; cargo: string | null }
interface Filtro { herr?: string | null; planta?: string | null; persona?: string | null }

// Cumplimiento de un conjunto de observaciones: cada semana vale su % (histórico) o, en la app, el promedio de sus
// herramientas: cada una ejecutadas ÷ exigidas según su frecuencia (RRC: días presente ÷ exigidos); así una herramienta
// diaria no pesa más que una semanal. El periodo es el promedio de sus semanas, como el "PROMEDIO MENSUAL" del Excel.
function resumen(obs: Obs[]) {
    const semanas = new Map<string, { vals: number[]; grupos: Map<string, { ejec: number; total: number; pcts: number[] }> }>();
    obs.forEach(o => {
        if (o.soloConteo) return;
        if (!semanas.has(o.semana)) semanas.set(o.semana, { vals: [], grupos: new Map() });
        const s = semanas.get(o.semana)!;
        if (o.hist) { s.vals.push(o.valor!); return; }
        const g = o.grupo || '';
        if (!s.grupos.has(g)) s.grupos.set(g, { ejec: 0, total: 0, pcts: [] });
        const x = s.grupos.get(g)!;
        if (o.valorApp != null) { x.pcts.push(o.valorApp); return; }
        x.total += 1; x.ejec += o.ejec!;
    });
    // Cada herramienta pesa igual en la semana: las de frecuencia (ejecutadas ÷ exigidas) y TE (promedio de sus plantas)
    const valorGrupo = (g: { ejec: number; total: number; pcts: number[] }) => (g.pcts.length ? promedio(g.pcts)! : (g.ejec / g.total) * 100);
    const valores = [...semanas.values()].map(s => (s.vals.length ? promedio(s.vals)!
        : s.grupos.size ? promedio([...s.grupos.values()].map(valorGrupo))! : null))
        .filter((v): v is number => v !== null);
    const te = obs.filter(o => !o.hist && o.grupo === 'TE' && o.valorApp != null);
    const ee = obs.filter(o => !o.hist && o.grupo === 'EE' && o.valorApp != null);
    const opt = obs.filter(o => !o.hist && o.grupo !== 'RRC' && o.valorApp == null && !o.soloConteo);
    const rrc = obs.filter(o => !o.hist && o.grupo === 'RRC' && !o.soloConteo);
    // Lo que realmente hizo (incluye las de más) y cuántas veces exigidas se recuperaron
    const conHechas = obs.filter(o => !o.hist && o.grupo !== 'RRC' && o.valorApp == null);
    return {
        valor: promedio(valores),
        semanas: valores.length,
        programadas: opt.length,
        ejecutadas: conHechas.reduce((a, o) => a + (o.hechas ?? (o.ejec === 1 ? 1 : 0)), 0),
        recuperadas: opt.reduce((a, o) => a + (o.recuperadaN || 0), 0),
        rrcRegistros: rrc.length,
        rrcPresentes: rrc.reduce((a, o) => a + (o.ejec || 0), 0),
        conHistorico: obs.some(o => o.hist),
        te: promedio(te.map(o => o.valorApp!)),
        ee: promedio(ee.map(o => o.valorApp!))
    };
}

// Ancla de mes/año de una observación, igual que pasaPeriodo y las tarjetas: el histórico usa el viernes de su
// semana (como el Excel) y la app su día. La semana ISO 53 tiene su viernes en enero del año siguiente, pero su
// año ISO es diciembre: se ancla a ese diciembre para no crear un mes del año siguiente que todavía no existe.
const anclaPeriodo = (o: Obs) => {
    const base = o.hist ? o.viernes : o.fecha;
    const anioSem = o.semana.slice(0, 4);
    return base.slice(0, 4) === anioSem ? base : `${anioSem}-12-${base.slice(8, 10)}`;
};
const claveGran = (o: Obs, g: Gran) => (g === 'dia' ? o.fecha : g === 'semana' ? o.semana : g === 'mes' ? anclaPeriodo(o).slice(0, 7) : anclaPeriodo(o).slice(0, 4));
const etiquetaGran = (k: string, g: Gran, variosAnios: boolean) =>
    g === 'dia' ? `${Number(k.slice(8, 10))}/${Number(k.slice(5, 7))}`
        : g === 'semana' ? `S${Number(k.slice(6))}${variosAnios ? ` ${k.slice(2, 4)}` : ''}`
            : g === 'mes' ? `${MESES[Number(k.slice(5, 7)) - 1].slice(0, 3)}${variosAnios ? ` ${k.slice(2, 4)}` : ''}`
                : k;
const nombreGran = (k: string, g: Gran) =>
    g === 'dia' ? k.split('-').reverse().join('/') : g === 'semana' ? `Semana ${Number(k.slice(6))} · ${k.slice(0, 4)}`
        : g === 'mes' ? `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}` : `Año ${k}`;

// Posición del mouse en la pantalla: el cuadro de información se dibuja fijo junto al puntero, en un portal
const raton = { x: 0, y: 0 };
if (typeof window !== 'undefined') window.addEventListener('mousemove', e => { raton.x = e.clientX; raton.y = e.clientY; }, { passive: true });
const TooltipFlotante = (props: any) => {
    if (!props.active || !props.payload?.length || typeof document === 'undefined') return null;
    const x = Math.min(raton.x + 14, window.innerWidth - 240), y = Math.min(raton.y + 14, window.innerHeight - 170);
    return createPortal(<div style={{ position: 'fixed', left: Math.max(8, x), top: Math.max(8, y), zIndex: 300, pointerEvents: 'none' }}><TooltipCumpl {...props} /></div>, document.body);
};

const TooltipCumpl = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
        <div className="bg-white border border-slate-200 rounded-xl shadow-md p-2.5 text-[11px] min-w-[190px] space-y-0.5">
            <p className="font-black text-slate-800 capitalize mb-1">{d.titulo || d.nombre}</p>
            <p className="flex justify-between gap-3"><span className="text-slate-600">Cumplimiento</span><span className="font-black" style={{ color: d.colectivo ? colorColectivo(d.valor) : colorSemaforo(d.valor) }}>{pct(d.valor)}</span></p>
            {d.colectivo ? (
                <p className="flex justify-between gap-3"><span className="text-slate-600">Límites</span><span className="font-black text-slate-800">sup. {LIM_SUP} % · inf. {LIM_INF} %</span></p>
            ) : (
                <p className="flex justify-between gap-3"><span className="text-slate-600">Meta</span><span className="font-black text-slate-800">{META_SP} %</span></p>
            )}
            {d.programadas > 0 && <p className="flex justify-between gap-3"><span className="text-slate-600">Realizadas / exigidas</span><span className="font-black text-slate-800">{d.ejecutadas} / {d.programadas}</span></p>}
            {d.recuperadas > 0 && <p className="flex justify-between gap-3"><span className="text-slate-600">Atrasos recuperados</span><span className="font-black text-amber-700">{d.recuperadas}</span></p>}
            {d.rrcRegistros > 0 && <p className="flex justify-between gap-3"><span className="text-slate-600">Asistencia RRC (presente / exigida)</span><span className="font-black text-slate-800">{d.rrcPresentes} / {d.rrcRegistros}</span></p>}
            {d.te != null && <p className="flex justify-between gap-3"><span className="text-slate-600">Trabajo Estandarizado (HDT)</span><span className="font-black text-slate-800">{pct(d.te)}</span></p>}
            {d.ee != null && <p className="flex justify-between gap-3"><span className="text-slate-600">Entrenamiento Estandarizado (HILU en L)</span><span className="font-black text-slate-800">{pct(d.ee)}</span></p>}
            {d.semanas > 1 && <p className="text-[10px] text-slate-400">Promedio de {d.semanas} semanas</p>}
            {d.conHistorico && <p className="text-[10px] text-slate-400">Incluye histórico (medición manual)</p>}
        </div>
    );
};

// Estadísticas de Producción → Cumplimiento del Sistema de Producción.
// Como el Power BI "BI SFPK": cumplimiento general FIRPLAK en el tiempo, por herramienta, por planta y por persona.
// Cumplimiento (meta 90 %): Hora-Hora, OPT, OPT Sistémica y Bitácora en automático desde el historial de cada módulo
// contra la frecuencia de las Reglas de Medición; RRC con la asistencia del módulo RRC. Hasta la última semana del Excel
// ILU CONSOLIDADO se usa su histórico.
// altoPx (opcional): alto fijo del recuadro completo en px CSS (Tablero de Control). Sin él, las gráficas se ajustan a la pantalla.
export default function CumplimientoSPDashboard({ altoPx }: { altoPx?: number } = {}) {
    const hoy = hoyIso();
    const anioActual = Number(hoy.slice(0, 4));

    // Historial de ejecución de cada herramienta y reglas de medición (frecuencias por rol)
    const [crudo, setCrudo] = useState<{ hh: any[]; opt: any[]; opts: any[]; bit: any[]; plantas: any[]; usuarios: any[] }>({ hh: [], opt: [], opts: [], bit: [], plantas: [], usuarios: [] });
    const [reglas, setReglas] = useState<ReglasSP>(completarReglas(REGLAS_INICIALES));
    // Solo salen las personas de las Reglas de Medición actuales que no estén ocultas (el Excel trae otras personas)
    const oculta = useCallback((nombre: string) => !personaVisibleSP(nombre, reglas), [reglas]);
    const [historico, setHistorico] = useState<HistoricoSP[]>([]);
    const [empleados, setEmpleados] = useState<Empleado[]>([]);
    const [asistencias, setAsistencias] = useState<AsistenciaRRC[]>([]);
    const [procesoPersonaRRC, setProcesoPersonaRRC] = useState<Map<string, string>>(new Map());
    // Persona de la RRC → todas las personas de su proceso (regla del equipo: basta que asista una)
    const [companerosRRC, setCompanerosRRC] = useState<Map<string, string[]>>(new Map());
    const [loading, setLoading] = useState(true);
    const [errores, setErrores] = useState<string[]>([]);
    const [teSemanal, setTeSemanal] = useState<TESemana[]>([]);
    const [eeSemanal, setEeSemanal] = useState<EESemana[]>([]);
    // EE por supervisor (sus operarios directos): se atribuye al supervisor; planta/jefe/director usan el EE por planta
    const [eeSupSemanal, setEeSupSemanal] = useState<EESupSemana[]>([]);
    // Ausencia (vacaciones + inactividad manual): para prorratear/eximir lo exigido por persona en la semana
    const [ausente, setAusente] = useState<((persona: string, fecha: string) => boolean) | null>(null);
    // Versiones de las reglas con su fecha de vigencia (cada semana se mide con la vigente en esa semana)
    const [versiones, setVersiones] = useState<VersionReglas[]>([]);

    // Pantalla completa (para presentar en TV/junta): agranda el recuadro a toda la pantalla y las gráficas usan todo el alto
    const seccionRef = useRef<HTMLElement>(null);
    const [pantallaCompleta, setPantallaCompleta] = useState(false);
    useEffect(() => {
        const onChange = () => setPantallaCompleta(document.fullscreenElement === seccionRef.current);
        document.addEventListener('fullscreenchange', onChange);
        return () => document.removeEventListener('fullscreenchange', onChange);
    }, []);
    const alternarPantallaCompleta = () => {
        if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
        const el = seccionRef.current;
        if (el?.requestFullscreen) el.requestFullscreen().catch(() => {});
    };

    // Eje de % ajustable: por defecto el eje se acerca a los datos (así en periodos largos con valores bajos las
    // columnas se ven más altas); con el botón se vuelve al eje fijo 0–100 %. Tope = máximo de los datos + aire,
    // redondeado a la decena, mínimo 20 y máximo 100 (si algún valor pasa de 90, llega a 100).
    const [ejeAjustado, setEjeAjustado] = useState(true);
    const topeEje = (vals: (number | null | undefined)[]) => {
        if (!ejeAjustado) return 100;
        const m = Math.max(0, ...vals.filter((v): v is number => v != null && isFinite(v)));
        if (m <= 0) return 100;
        return Math.min(100, Math.max(20, Math.ceil((m + 5) / 10) * 10));
    };

    const [anios, setAnios] = useState<number[]>([anioActual]);
    const [meses, setMeses] = useState<number[]>([]);
    const [semanasSel, setSemanasSel] = useState<string[]>([]);
    const [diasSel, setDiasSel] = useState<string[]>([]);
    // Filtro Planta del encabezado (varias); el clic en la gráfica de plantas elige una sola
    const [plantasSel, setPlantasSel] = useState<string[]>([]);
    // Seguimiento (gráfica derecha): diario o semanal. La izquierda siempre es mensual.
    const [granSeg, setGranSeg] = useState<'dia' | 'semana'>('semana');
    // Clic en un mes: el seguimiento (semanal o diario) muestra solo las semanas o días de ese mes, aunque luego se
    // elija una semana o un día; se quita con otro clic en el mes o con "Ver todo"
    const [mesSeg, setMesSeg] = useState<string | null>(null);
    // Columna elegida en cualquiera de las dos gráficas (con su granularidad)
    const [sel, setSel] = useState<{ key: string; gran: Gran } | null>(null);
    const selPeriodo = sel?.key ?? null;
    const setSelPeriodo = (v: null) => setSel(v);
    const [selHerr, setSelHerr] = useState<string | null>(null);
    const [selPlanta, setSelPlanta] = useState<string | null>(null);
    const [selPersona, setSelPersona] = useState<string | null>(null);
    const [rol, setRol] = useState<Rol | 'todos'>('todos');

    useEffect(() => {
        let vivo = true;
        (async () => {
            const errs: string[] = [];
            await cargarPlantasSP();
            const [rg, hh, op, r, bt, pl, us, h, e, a, cr, cp] = await Promise.all([
                supabase.from('sp_reglas_medicion').select('datos').eq('clave', 'reglas').maybeSingle(),
                supabase.from('Hora_Hora').select('*').gte('fecha', '2026-01-01'),
                supabase.from('OPT').select('*').gte('Create_at', '2026-01-01'),
                supabase.from('opt_registros').select('created_at, user_email, modulo_tipo, planta'),
                supabase.from('seguimiento_bitacora').select('fecha, completado, id_supervisor, plantillas_actividades ( id_planta )').eq('completado', true).gte('fecha', '2026-01-01'),
                supabase.from('plantas').select('id, nombre'),
                supabase.from('usuarios').select('id, nombre, correo'),
                supabase.from('sp_cumplimiento_historico').select('fecha, nivel, planta, persona, rol, herramienta, cumplimiento'),
                supabaseTalentoHumano.from('empleados').select('nombreCompleto, correo_electronico, cargo'),
                supabase.from('registro_asistencia').select('fecha, responsable, estado'),
                supabase.from('cat_responsables').select('nombre, proceso_id'),
                supabase.from('cat_procesos').select('id, nombre')
            ]);
            if (a.error) errs.push(`Asistencia RRC: ${a.error.message}`);
            if (hh.error) errs.push(`Hora a Hora: ${hh.error.message}`);
            if (op.error) errs.push(`OPT Operativa: ${op.error.message}`);
            if (r.error) errs.push(`OPT Sistémica: ${r.error.message}`);
            if (bt.error) errs.push(`Bitácora: ${bt.error.message}`);
            if (us.error) errs.push(`Usuarios: ${us.error.message}`);
            if (h.error) errs.push(`Histórico Excel ILU: ${h.error.message}${/does not exist|schema cache/.test(h.error.message) ? ' (falta ejecutar sistema_produccion_cumplimiento.sql)' : ''}`);
            if (e.error) errs.push(`Empleados: ${e.error.message}`);
            if (!vivo) return;
            const reglasCargadas = completarReglas((rg.data?.datos as ReglasSP) || REGLAS_INICIALES);
            if (rg.data?.datos) setReglas(reglasCargadas);
            const vr = await supabase.from('sp_reglas_versiones').select('vigente_desde, datos').order('vigente_desde', { ascending: true });
            if (vr.error) errs.push(`Versiones de las reglas: ${/sp_reglas_versiones|relation|schema cache/i.test(vr.error.message) ? 'falta ejecutar sp_reglas_versiones.sql; se usan las reglas actuales para todas las semanas' : vr.error.message}`);
            else setVersiones(((vr.data || []) as { vigente_desde: string; datos: ReglasSP }[]).map(x => ({ desde: x.vigente_desde, reglas: completarReglas(x.datos) })));
            setCrudo({ hh: hh.data || [], opt: op.data || [], opts: r.data || [], bit: bt.data || [], plantas: pl.data || [], usuarios: us.data || [] });
            // Filas por persona del Excel: solo las personas de las reglas (no ocultas)
            setHistorico(((h.data as HistoricoSP[]) || []).filter(x => !(x.nivel === 'persona' && x.persona && !personaVisibleSP(aliasPersonaSP(x.persona), reglasCargadas))).map(x => ({ ...x, planta: x.planta ? codigoPlantaSP(x.planta) : x.planta, persona: x.persona ? nombreEnReglas(aliasPersonaSP(x.persona), reglasCargadas) : x.persona, cumplimiento: Number(x.cumplimiento) })));
            setEmpleados((e.data as Empleado[]) || []);
            setAsistencias((a.data as AsistenciaRRC[]) || []);
            // Persona de la RRC → planta, según su proceso
            const procs = new Map(((cp.data as { id: string; nombre: string }[]) || []).map(x => [x.id, norm(x.nombre)]));
            const pp = new Map<string, string>();
            ((cr.data as { nombre: string; proceso_id: string }[]) || []).forEach(x => {
                const planta = PLANTA_DE_PROCESO_RRC[procs.get(x.proceso_id) || ''];
                if (planta) { pp.set(norm(x.nombre), planta); pp.set(norm(resolveNombreCompleto(x.nombre)), planta); }
            });
            setProcesoPersonaRRC(pp);
            const porProceso = new Map<string, string[]>();
            ((cr.data as { nombre: string; proceso_id: string }[]) || []).forEach(x => {
                if (!x.proceso_id) return;
                if (!porProceso.has(x.proceso_id)) porProceso.set(x.proceso_id, []);
                porProceso.get(x.proceso_id)!.push(resolveNombreCompleto(x.nombre));
            });
            const comp = new Map<string, string[]>();
            ((cr.data as { nombre: string; proceso_id: string }[]) || []).forEach(x => {
                const l = porProceso.get(x.proceso_id) || [];
                if (!l.length) return;
                comp.set(norm(x.nombre), l);
                comp.set(norm(resolveNombreCompleto(x.nombre)), l);
            });
            setCompanerosRRC(comp);
            setErrores(errs);
            setLoading(false);

            // Trabajo Estandarizado por planta (no bloquea el resto del tablero)
            try {
                const { filas, errores: errTE } = await actualizarTrabajoEstandarizado();
                if (!vivo) return;
                setTeSemanal(filas);
                if (errTE.length) setErrores(prev => [...prev, ...errTE]);
            } catch (e: any) {
                if (vivo) setErrores(prev => [...prev, `Trabajo Estandarizado: ${e?.message || e}`]);
            }

            // Entrenamiento Estandarizado por planta (HILU, no bloquea el resto del tablero)
            try {
                const { filas, errores: errEE } = await actualizarEntrenamientoEstandarizado();
                if (!vivo) return;
                setEeSemanal(filas);
                if (errEE.length) setErrores(prev => [...prev, ...errEE]);
            } catch (e: any) {
                if (vivo) setErrores(prev => [...prev, `Entrenamiento Estandarizado: ${e?.message || e}`]);
            }

            // EE por supervisor (operarios directos): guarda la foto de la semana y trae todas las semanas congeladas
            try {
                const { filas, errores: errSup } = await actualizarSupervisoresEE();
                if (!vivo) return;
                setEeSupSemanal(filas);
                if (errSup.length) setErrores(prev => [...prev, ...errSup]);
            } catch (e: any) {
                if (vivo) setErrores(prev => [...prev, `Entrenamiento Estandarizado (supervisores): ${e?.message || e}`]);
            }

            // Ausencias (vacaciones + inactividad): no bloquea el tablero; si falla, no prorratea (sin falsos positivos)
            try {
                const { ausente: fn, vacacionesError, inactividadError } = await cargarAusentesSP();
                if (!vivo) return;
                setAusente(() => fn);
                if (vacacionesError) setErrores(prev => [...prev, `Vacaciones (no se descontaron): ${vacacionesError}`]);
                if (inactividadError && !/falta ejecutar/.test(inactividadError)) setErrores(prev => [...prev, `Inactividad: ${inactividadError}`]);
            } catch (e: any) {
                if (vivo) setErrores(prev => [...prev, `Ausencias: ${e?.message || e}`]);
            }
        })();
        return () => { vivo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Personas: correo o nombre del agendamiento → nombre del empleado; el histórico trae nombres cortos
    const empPorCorreo = useMemo(() => {
        const m = new Map<string, Empleado>();
        empleados.forEach(e => { if (e.correo_electronico) m.set(norm(e.correo_electronico), e); m.set(norm(e.nombreCompleto), e); });
        return m;
    }, [empleados]);

    // Fin del histórico: desde la semana siguiente manda la app
    const finHistorico = useMemo(() => {
        const ult = historico.reduce((m, h) => (h.fecha > m ? h.fecha : m), '');
        if (!ult) return '';
        const [y, mo, d] = ult.split('-').map(Number);
        const t = new Date(Date.UTC(y, mo - 1, d));
        t.setUTCDate(t.getUTCDate() + (7 - (t.getUTCDay() || 7))); // domingo de esa semana
        return t.toISOString().slice(0, 10);
    }, [historico]);

    // Herramientas automáticas (Hora-Hora, OPT, OPT Sistémica, Bitácora): historial de ejecución de cada módulo contra la
    // frecuencia de las Reglas de Medición, por persona; la planta es la registrada en la ejecución (o la de la persona).
    const { cuposApp, sinPersona } = useMemo(() => {
        const nombreDeCorreo = (c: string | null | undefined) => (c ? empPorCorreo.get(norm(c))?.nombreCompleto || c : '');
        const usuarios = new Map<number, { nombre: string; correo: string | null }>(crudo.usuarios.map((u: any) => [u.id, { nombre: u.nombre, correo: u.correo }]));
        const plantas = new Map<number, string>(crudo.plantas.map((x: any) => [x.id, x.nombre]));
        const ej: Ejecucion[] = [];
        // La columna real es "Realizado por" (con espacio), quien EJECUTÓ la observación: ese es el que se mide, no quien
        // la creó. Antes se leía x.realizado_por (no existe) → caía a creado_por y dejaba sin medir a supervisores que
        // registran bajo otra cuenta (ej. María Isabel). Fallback a creado_por/correo cuando "Realizado por" está vacío.
        crudo.hh.forEach((x: any) => ej.push({ herr: 'AF', fecha: fechaLocal(x.fecha), quien: x['Realizado por'] || x.realizado_por || x.creado_por || nombreDeCorreo(x.creado_por_email), email: nombreDeCorreo(x.creado_por_email), planta: x.planta }));
        crudo.opt.forEach((x: any) => ej.push({ herr: 'OPT', fecha: fechaLocal(x.Create_at), quien: nombreDeCorreo(x['Created By']) || nombreDeCorreo(x.Created), email: nombreDeCorreo(x.Created), planta: x.Planta }));
        crudo.opts.forEach((x: any) => ej.push({ herr: 'OPTS', fecha: fechaLocal(x.created_at), quien: nombreDeCorreo(x.user_email), planta: x.planta }));
        // Bitácora: un día por supervisor con al menos una actividad completada
        const dias = new Map<string, Ejecucion>();
        crudo.bit.forEach((x: any) => {
            const u = usuarios.get(x.id_supervisor);
            if (!u) return;
            const k = `${x.id_supervisor}|${x.fecha}`;
            if (!dias.has(k)) dias.set(k, { herr: 'BIT', fecha: fechaLocal(x.fecha), quien: u.nombre, email: nombreDeCorreo(u.correo), planta: plantas.get(x.plantillas_actividades?.id_planta) || null });
        });
        ej.push(...dias.values());
        // RRC: cada día con asistencia "Presente" en el módulo RRC es una ejecución; se exige la frecuencia de las reglas
        // (por ahora solo asistencia; a futuro, robustez de la RRC y cierre de los temas abiertos).
        // Regla del equipo (01/12/2026): basta que asista una persona del proceso (ej. MS rota entre Dimer, Jakeline y
        // Osnar); ese día cuenta como asistido para todas las personas del proceso. La asistencia personal se sigue
        // viendo en los indicadores del módulo RRC.
        const diasRrc = new Set<string>();
        asistencias.forEach(x => {
            if (x.estado !== 'Presente' || !x.fecha) return;
            const completo = resolveNombreCompleto(x.responsable);
            const fecha = x.fecha.slice(0, 10);
            const grupo = companerosRRC.get(norm(completo)) || companerosRRC.get(norm(x.responsable)) || [completo];
            grupo.forEach(nombre => {
                const k = `${norm(nombre)}|${fecha}`;
                if (diasRrc.has(k)) return;
                diasRrc.add(k);
                ej.push({ herr: 'RRC', fecha, quien: nombre, planta: procesoPersonaRRC.get(norm(nombre)) || procesoPersonaRRC.get(norm(completo)) || null });
            });
        });
        const desde = finHistorico ? new Date(Date.parse(`${finHistorico}T00:00:00Z`) + 86400000).toISOString().slice(0, 10) : `${anioActual}-01-01`;
        const vs: VersionReglas[] = versiones.length ? versiones : [{ desde: '2000-01-03', reglas }];
        const { cupos, sinPersona } = calcularCuposVersiones(ej, vs, desde, hoy, ausente || undefined);
        return { cuposApp: cupos.map(c => ({ ...c, persona: aliasPersonaSP(titulo(c.persona)), rolP: rolTablero(c.rol) })), sinPersona };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [crudo, reglas, versiones, finHistorico, hoy, empPorCorreo, asistencias, procesoPersonaRRC, companerosRRC, ausente]);

    // Semanas que mide la app: desde el lunes siguiente al histórico (S44) hasta la semana en curso. EE y TE no guardan
    // historia por fecha, así que estas semanas sin foto se igualan con la foto más reciente de cada planta.
    const semanasApp = useMemo(() => {
        const sumar1 = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
        const desde = finHistorico ? sumar1(finHistorico) : `${hoy.slice(0, 4)}-01-01`;
        return semanasEntre(desde, hoy);
    }, [finHistorico, hoy]);

    // Trabajo Estandarizado: un % por planta y semana (50 % cobertura + 50 % calidad HDT), según las reglas
    const teApp = useMemo(() => {
        return igualarSemanas(teSemanal, semanasApp).filter(x => {
            const h = (reglasVigentes(versiones, x.fecha) || reglas).herramientas.find(y => y.codigo === 'TE');
            return x.te != null && !!h && Object.values(h.roles).includes('aplica') && h.plantas[x.planta] !== 'no_aplica';
        });
    }, [teSemanal, reglas, versiones, semanasApp]);

    // Entrenamiento Estandarizado: un % por planta y semana (operarios en L/U ÷ operarios), según las reglas
    const eeApp = useMemo(() => {
        return igualarSemanas(eeSemanal, semanasApp).filter(x => {
            const h = (reglasVigentes(versiones, x.fecha) || reglas).herramientas.find(y => y.codigo === 'EE');
            return x.ee != null && !!h && Object.values(h.roles).includes('aplica') && h.plantas[x.planta] !== 'no_aplica';
        });
    }, [eeSemanal, reglas, versiones, semanasApp]);

    // RRC: se mide con los cupos de la frecuencia (cuposApp, herramienta RRC); ya no como presentes ÷ registros
    const rrcApp = useMemo(() => [] as { fecha: string; persona: string; rolP: Rol; planta: string | null; ejec: number }[], []);

    // Persona → sus plantas y su rol (de los cupos). EE y TE son por planta, pero se le atribuyen a la persona que es
    // responsable de esas plantas (supervisor/jefe/director), si la herramienta aplica a su rol en las Reglas.
    const plantasPorPersona = useMemo(() => {
        const m = new Map<string, Set<string>>();
        cuposApp.forEach(c => { const k = norm(c.persona); if (!m.has(k)) m.set(k, new Set()); c.plantas.forEach(p => m.get(k)!.add(p)); });
        return m;
    }, [cuposApp]);
    const rolSPpersona = useMemo(() => {
        const m = new Map<string, RolSP>();
        cuposApp.forEach(c => { const k = norm(c.persona); if (!m.has(k)) m.set(k, c.rol); });
        return m;
    }, [cuposApp]);
    // Planta oficial por nombre NORMALIZADO (en las Reglas los valores ya son códigos: ['CALID'], ['MS']…). Se indexa por
    // norm() porque el nombre que llega de los cupos/histórico puede traer tildes o venir sin apellidos.
    const plantaPersonaNorm = useMemo(() => {
        const m = new Map<string, string[]>();
        Object.entries(reglas.plantaPersona || {}).forEach(([n, v]) => { const l = Array.isArray(v) ? v : v ? [v] : []; if (l.length) m.set(norm(n), l); });
        return m;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reglas]);
    // Plantas OFICIALES de la persona (Reglas → plantaPersona). Es su "casa": un supervisor de Calidad es CALID aunque
    // ejecute RRC/OPT en MS o FV (inspectores de calidad se miden solo como Calidad). Si las Reglas no la ubican, se usa
    // la planta de sus cupos como respaldo.
    const plantasOficiales = (persona: string) => {
        const of = plantaPersonaNorm.get(norm(persona));
        return of && of.length ? of : [...(plantasPorPersona.get(norm(persona)) || [])];
    };
    // ¿La persona estuvo ausente (vacaciones/inactividad) TODA la semana hábil (lun–vie)? Si sí, esa semana no se le mide
    // nada: ni EE ni TE por planta (los cupos de frecuencia ya se prorratean a 0 por la ausencia). Así una semana completa
    // de vacaciones (p. ej. Estiven en la S50) desaparece de su cumplimiento, no se le exige el EE/TE de su planta.
    const ausenteSemana = (persona: string, viernes: string) => {
        if (!ausente) return false;
        const dia = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
        for (let i = 0; i < 5; i++) if (!ausente(persona, dia(viernes, -i))) return false;  // vie, jue, mié, mar, lun
        return true;
    };
    // Plantas de la persona que entran, cruzando con el filtro Planta del encabezado (si hay)
    const plantasDeLaPersona = (persona: string, plantasFiltro: string[]) => {
        const suyas = plantasOficiales(persona);
        return plantasFiltro.length ? suyas.filter(p => plantasFiltro.includes(p)) : suyas;
    };
    // ¿La herramienta por planta (TE/EE) aplica al rol de la persona, según la versión de las Reglas de esa fecha?
    const herrPlantaAplica = (cod: 'TE' | 'EE', persona: string, fecha: string) => {
        const rol = rolSPpersona.get(norm(persona));
        const h = (reglasVigentes(versiones, fecha) || reglas).herramientas.find(y => y.codigo === cod);
        return !!h && !!rol && h.roles[rol] === 'aplica';
    };
    // EE de hoy por planta y por supervisor (la HILU no guarda historia: el mismo valor vale para todas las semanas)
    const eePlantaHoy = useMemo(() => {
        const m = new Map<string, number>();
        [...eeSemanal].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(x => { if (x.ee != null) m.set(x.planta, x.ee); });
        return m;
    }, [eeSemanal]);
    const eeSupHoy = useMemo(() => {
        const m = new Map<string, { ee: number; operarios: number | null; enL: number | null }>();
        [...eeSupSemanal].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(x => { if (x.ee != null) m.set(norm(x.supervisor), { ee: x.ee, operarios: x.operarios, enL: x.en_l }); });
        return m;
    }, [eeSupSemanal]);
    // EE por planta y por supervisor CONGELADO por semana (la foto que se guardó esa semana). Las semanas sin foto se
    // rellenan con la última foto anterior (o la primera disponible). Así la historia de cada semana no se mueve cuando
    // la HILU cambia después.
    const eePlantaPorSemana = useMemo(() => {
        const m = new Map<string, Map<string, number>>();
        eeApp.forEach(x => { if (x.ee == null) return; if (!m.has(x.semana)) m.set(x.semana, new Map()); m.get(x.semana)!.set(x.planta, x.ee); });
        return m;
    }, [eeApp]);
    const eeSupPorSemana = useMemo(() => {
        const porSup = new Map<string, EESupSemana[]>();
        eeSupSemanal.forEach(x => { if (x.ee == null) return; const k = norm(x.supervisor); if (!porSup.has(k)) porSup.set(k, []); porSup.get(k)!.push(x); });
        const m = new Map<string, Map<string, { ee: number; operarios: number | null; enL: number | null }>>();
        semanasApp.forEach(s => m.set(s.clave, new Map()));
        porSup.forEach((filas, sup) => {
            const ord = [...filas].sort((a, b) => a.semana.localeCompare(b.semana));
            const bySem = new Map(ord.map(f => [f.semana, f]));
            let last = ord[0] || null;
            semanasApp.forEach(s => {
                const d = bySem.get(s.clave); if (d) last = d;
                const use = d || last; if (use && use.ee != null) m.get(s.clave)!.set(sup, { ee: use.ee, operarios: use.operarios, enL: use.en_l });
            });
        });
        return m;
    }, [eeSupSemanal, semanasApp]);
    // EE que se le atribuye a una persona según su rol: supervisor → sus operarios directos; jefe → promedio de sus
    // plantas; director (Gerente) → promedio de todas; otros → promedio de sus plantas. Si se pasa `semana`, usa la foto
    // congelada de esa semana; si no, la de hoy. Devuelve % y un detalle legible.
    // `plantasFiltro`: si hay plantas seleccionadas (clic en la gráfica de plantas o filtro Planta), el EE de la persona
    // se restringe a esas plantas; un supervisor que no pertenece a ninguna de ellas devuelve null (sale del gráfico).
    const eeDePersona = (persona: string, semana?: string, plantasFiltro?: string[]): { ee: number | null; detalle: string } => {
        const rol = rolSPpersona.get(norm(persona));
        const mapPlanta = (semana && eePlantaPorSemana.get(semana)) || eePlantaHoy;
        const mapSup = (semana && eeSupPorSemana.get(semana)) || eeSupHoy;
        const filtro = plantasFiltro && plantasFiltro.length ? plantasFiltro : null;
        const prom = (plts: string[]) => { const base = filtro ? plts.filter(p => filtro.includes(p)) : plts; const v = base.map(p => mapPlanta.get(p)).filter((x): x is number => x != null); return { ee: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, detalle: base.filter(p => mapPlanta.has(p)).map(p => `${p} ${Math.round(mapPlanta.get(p)!)} %`).join(' · ') }; };
        if (rol === 'Supervisor') {
            // Con filtro de planta, el supervisor solo cuenta si su planta OFICIAL está entre las seleccionadas
            if (filtro && !plantasOficiales(persona).some(p => filtro.includes(p))) return { ee: null, detalle: '' };
            const s = mapSup.get(norm(persona));
            return s ? { ee: s.ee, detalle: `${s.enL ?? '—'} de ${s.operarios ?? '—'} operarios directos en L/U` } : { ee: null, detalle: 'sin operarios directos' };
        }
        if (rol === 'Gerente') return prom([...mapPlanta.keys()]);
        if (rol === 'Jefe') { const j = EE_JEFE_PLANTAS.find(j => norm(j.jefe) === norm(persona)); return prom(j ? j.plantas : [...(plantasPorPersona.get(norm(persona)) || [])]); }
        return prom([...(plantasPorPersona.get(norm(persona)) || [])]);
    };

    // Observaciones según el filtro cruzado (herramienta / planta / persona)
    const observaciones = (f: Filtro): Obs[] => {
        const out: Obs[] = [];
        // Plantas en juego: la elegida en la gráfica o las del filtro Planta del encabezado
        const plantas = f.planta ? [f.planta] : plantasSel;
        const nivel = f.persona ? 'persona' : plantas.length ? 'planta' : 'firplak';
        // Persona + planta: el histórico de personas no tiene planta, solo cuenta la app.
        // EE y TE son herramientas que la app empezó a medir en la S44 (operarios en L/U y HDT por planta); el histórico
        // de Excel (hasta la S43) solo tenía el cumplimiento GENERAL, no EE/TE por planta. Por eso el histórico nunca
        // alimenta el EE ni el TE: si no, un valor de Excel en S43 (p. ej. 100) inflaría el promedio del EE/TE de la app.
        if (!(f.persona && plantas.length) && !plantas.includes(SIN_PLANTA) && f.herr !== 'EE' && f.herr !== 'TE') {
            historico.forEach(h => {
                if (h.nivel !== nivel) return;
                if (h.herramienta === 'EE' || h.herramienta === 'TE') return;
                if ((h.herramienta || null) !== (f.herr || null)) return;
                if (nivel === 'planta' && !plantas.includes(h.planta || '')) return;
                if (nivel === 'persona' && norm(h.persona) !== norm(f.persona)) return;
                const s = semanaDe(h.fecha);
                out.push({ fecha: s.viernes, semana: s.clave, viernes: s.viernes, valor: h.cumplimiento, hist: true });
            });
        }
        cuposApp.forEach(c => {
            if (f.herr && c.herr !== f.herr) return;
            if (!enPlantas(c.plantas, plantas)) return;
            if (f.persona && norm(c.persona) !== norm(f.persona)) return;
            const s = semanaDe(c.fecha);
            // Las de más cuentan en lo hecho (2/1), no en el cumplimiento; una recuperada vale 50 % pero no es "hecha"
            if (c.extra) { out.push({ fecha: c.fecha, semana: s.clave, viernes: s.viernes, ejec: 0, hechas: 1, soloConteo: true, hist: false, grupo: c.herr }); return; }
            out.push({ fecha: c.fecha, semana: s.clave, viernes: s.viernes, ejec: c.ejec, hechas: c.ejec === 1 && !c.recuperadaCon ? 1 : 0, hist: false, grupo: c.herr, recuperada: !!c.recuperadaCon, recuperadaN: c.recuperadaCon ? c.recuperadaCon.split(',').filter(Boolean).length : 0 });
        });
        // TE es por planta. Para una persona, se le atribuye el TE de SUS plantas (si TE aplica a su rol); para una
        // planta/FIRPLAK, las plantas del filtro. Con varias plantas, la semana promedia sus % (grupo 'TE').
        if (!f.herr || f.herr === 'TE') {
            const plts = f.persona ? plantasDeLaPersona(f.persona, plantas) : plantas;
            if (!(f.persona && !plts.length)) teApp.forEach(x => {
                if (plts.length && !plts.includes(x.planta)) return;
                if (f.persona && !herrPlantaAplica('TE', f.persona, x.fecha)) return;
                const s = semanaDe(x.fecha);
                if (f.persona && ausenteSemana(f.persona, s.viernes)) return;  // ausente toda la semana: no se le mide
                out.push({ fecha: x.fecha, semana: x.semana, viernes: s.viernes, valorApp: x.te!, hist: false, grupo: 'TE' });
            });
        }
        // EE: a una persona se le atribuye según su rol (supervisor → operarios directos; jefe/director → promedio de
        // plantas); un solo valor para todas las semanas (la HILU no guarda historia). Por planta/FIRPLAK: el EE por planta.
        if (!f.herr || f.herr === 'EE') {
            const per = f.persona;
            if (per) {
                semanasApp.forEach(s => { if (!herrPlantaAplica('EE', per, s.viernes)) return; if (ausenteSemana(per, s.viernes)) return; const { ee } = eeDePersona(per, s.clave, plantas); if (ee != null) out.push({ fecha: s.viernes, semana: s.clave, viernes: s.viernes, valorApp: ee, hist: false, grupo: 'EE' }); });
            } else eeApp.forEach(x => {
                if (plantas.length && !plantas.includes(x.planta)) return;
                const s = semanaDe(x.fecha);
                out.push({ fecha: x.fecha, semana: x.semana, viernes: s.viernes, valorApp: x.ee!, hist: false, grupo: 'EE' });
            });
        }
        if (!f.herr || f.herr === 'RRC') rrcApp.forEach(x => {
            if (plantas.length && !plantas.includes(x.planta || SIN_PLANTA)) return;
            if (f.persona && norm(x.persona) !== norm(f.persona)) return;
            const s = semanaDe(x.fecha);
            out.push({ fecha: x.fecha, semana: s.clave, viernes: s.viernes, ejec: x.ejec, hist: false, grupo: 'RRC' });
        });
        return out;
    };

    // Filtros de periodo (Año → Mes → Semana → Día)
    const pasaPeriodo = (o: Obs) => {
        const f = anclaPeriodo(o);
        if (anios.length && !anios.includes(Number(f.slice(0, 4)))) return false;
        if (meses.length && !meses.includes(Number(f.slice(5, 7)))) return false;
        if (semanasSel.length && !semanasSel.includes(o.semana)) return false;
        if (diasSel.length && (o.hist || !diasSel.includes(o.fecha))) return false;
        return true;
    };
    // Columna elegida en las gráficas y, si se eligió un mes (chip "Mes: …"), solo ese mes: así la tarjeta y las gráficas
    // por herramienta, planta y persona miden el mismo periodo que el seguimiento semanal
    const enSel = (o: Obs) => (!sel || claveGran(o, sel.gran) === sel.key) && (!mesSeg || claveGran(o, 'mes') === mesSeg);
    const cruce = (excepto?: 'herr' | 'planta' | 'persona'): Filtro => ({
        herr: excepto === 'herr' ? null : selHerr,
        planta: excepto === 'planta' ? null : selPlanta,
        persona: excepto === 'persona' ? null : selPersona
    });

    // Opciones de los filtros con datos
    const fechasConDato = useMemo(() => {
        const s = new Set<string>();
        historico.forEach(h => { const w = semanaDe(h.fecha); s.add(w.viernes.slice(0, 4) === String(w.anio) ? w.viernes : `${w.anio}-12-${w.viernes.slice(8, 10)}`); });
        cuposApp.forEach(c => s.add(c.fecha));
        rrcApp.forEach(x => s.add(x.fecha));
        teApp.forEach(x => s.add(x.fecha));
        eeApp.forEach(x => s.add(x.fecha));
        return [...s].sort();
    }, [historico, cuposApp, rrcApp, teApp, eeApp, eePlantaHoy, eeSupHoy, eePlantaPorSemana, eeSupPorSemana, semanasApp]);
    const aniosDisponibles = useMemo(() => {
        const s = new Set(fechasConDato.map(f => Number(f.slice(0, 4))));
        s.add(anioActual);
        return [...s].sort((a, b) => b - a);
    }, [fechasConDato, anioActual]);
    const variosAnios = (anios.length ? anios.length : aniosDisponibles.length) > 1;
    const fechasFiltradas = fechasConDato.filter(f => (!anios.length || anios.includes(Number(f.slice(0, 4)))) && (!meses.length || meses.includes(Number(f.slice(5, 7)))));
    const opcionesSemana = useMemo(() => {
        const m = new Map<string, string>();
        fechasFiltradas.forEach(f => { const s = semanaDe(f); m.set(s.clave, `Semana ${s.semana}${variosAnios ? ` · ${s.anio}` : ''}`); });
        return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([value, label]) => ({ value, label }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fechasFiltradas.join(), variosAnios]);
    const opcionesDia = useMemo(() => [...cuposApp.map(c => c.fecha), ...rrcApp.map(x => x.fecha)]
        .filter((f, i, a) => a.indexOf(f) === i && fechasFiltradas.includes(f) && (!semanasSel.length || semanasSel.includes(semanaDe(f).clave)))
        .sort().map(f => ({ value: f, label: f.split('-').reverse().join('/').slice(0, variosAnios ? 10 : 5) })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [cuposApp, rrcApp, fechasFiltradas.join(), semanasSel, variosAnios]);

    const limpiarSel = () => { setSelPeriodo(null); };
    const cambiarAnios = (v: string[]) => { setAnios(v.map(Number)); setSemanasSel([]); setDiasSel([]); limpiarSel(); };
    const cambiarMeses = (v: string[]) => { setMeses(v.map(Number)); setSemanasSel([]); setDiasSel([]); limpiarSel(); };
    const cambiarSemanas = (v: string[]) => { setSemanasSel(v); setDiasSel([]); limpiarSel(); };
    const cambiarDias = (v: string[]) => { setDiasSel(v); limpiarSel(); };

    // 1) Cumplimiento general FIRPLAK en el tiempo
    const obsGeneral = useMemo(() => observaciones(cruce()).filter(pasaPeriodo),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [historico, cuposApp, rrcApp, teApp, eeApp, eePlantaHoy, eeSupHoy, eePlantaPorSemana, eeSupPorSemana, semanasApp, selHerr, selPlanta, selPersona, plantasSel, anios, meses, semanasSel, diasSel]);
    const columnasDe = (gran: Gran, mes: string | null = null) => {
        const g = new Map<string, Obs[]>();
        obsGeneral.forEach(o => {
            if (gran === 'dia' && o.hist) return; // el histórico es semanal
            if (mes && claveGran(o, 'mes') !== mes) return;
            const k = claveGran(o, gran);
            if (!g.has(k)) g.set(k, []);
            g.get(k)!.push(o);
        });
        return [...g.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, os]) => {
            const r = resumen(os);
            return { key, label: etiquetaGran(key, gran, variosAnios), nombre: nombreGran(key, gran), ...r };
        }).filter(c => c.valor !== null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const columnasMes = useMemo(() => columnasDe('mes'), [obsGeneral, variosAnios]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const columnasSeg = useMemo(() => columnasDe(granSeg, mesSeg), [obsGeneral, granSeg, variosAnios, mesSeg]);
    useEffect(() => {
        if (!sel) return;
        const cols = sel.gran === 'mes' ? columnasMes : sel.gran === granSeg ? columnasSeg : [];
        if (!cols.some(c => c.key === sel.key)) setSel(null);
    }, [columnasMes, columnasSeg, granSeg, sel]);

    // Categorías (herramienta / planta / persona) en el periodo filtrado y la columna elegida
    const categoria = (f: Filtro) => resumen(observaciones(f).filter(o => pasaPeriodo(o) && enSel(o)));
    const porHerramienta = useMemo(() => {
        const codigos = new Set<string>();
        historico.forEach(h => { if (h.herramienta) codigos.add(h.herramienta); });
        cuposApp.forEach(c => codigos.add(c.herr));
        if (rrcApp.length) codigos.add('RRC');
        if (teApp.length) codigos.add('TE');
        if (eeApp.length) codigos.add('EE');
        return [...codigos].map(c => ({ key: c, nombre: nombreHerramienta(c), ...categoria({ ...cruce('herr'), herr: c }) }))
            .filter(x => x.valor !== null).sort((a, b) => b.valor! - a.valor!);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [historico, cuposApp, rrcApp, teApp, eeApp, eePlantaHoy, eeSupHoy, eePlantaPorSemana, eeSupPorSemana, semanasApp, selPlanta, selPersona, selPeriodo, sel, mesSeg, plantasSel, anios, meses, semanasSel, diasSel]);
    const porPlanta = useMemo(() => {
        const plantas = plantasSel.length ? [...plantasSel] : PLANTAS_SP.map(p => p.value);
        if (!plantasSel.length && (cuposApp.some(c => !c.plantas.length) || rrcApp.some(x => !x.planta))) plantas.push(SIN_PLANTA);
        return plantas.map(p => ({ key: p, nombre: p, titulo: p === SIN_PLANTA ? SIN_PLANTA : `${p} · ${nombrePlanta(p)}`, ...categoria({ ...cruce('planta'), planta: p }) }))
            .filter(x => x.valor !== null)
            .sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1) || a.key.localeCompare(b.key));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [historico, cuposApp, rrcApp, teApp, eeApp, eePlantaHoy, eeSupHoy, eePlantaPorSemana, eeSupPorSemana, semanasApp, selHerr, selPersona, selPeriodo, sel, mesSeg, plantasSel, anios, meses, semanasSel, diasSel]);
    const personas = useMemo(() => {
        const m = new Map<string, { nombre: string; rol: Rol }>();
        historico.forEach(h => { if (h.nivel === 'persona' && h.persona) m.set(norm(h.persona), { nombre: titulo(h.persona), rol: (h.rol as Rol) || 'Otro' }); });
        cuposApp.forEach(c => { const k = norm(c.persona); if (!m.has(k)) m.set(k, { nombre: c.persona, rol: c.rolP }); });
        rrcApp.forEach(x => { const k = norm(x.persona); if (!m.has(k)) m.set(k, { nombre: x.persona, rol: x.rolP }); });
        // Ocultas en las reglas actuales: no salen en la gráfica ni en el resumen por persona
        return [...m.values()].filter(p => !oculta(p.nombre));
    }, [historico, cuposApp, rrcApp, oculta]);
    // Opciones del filtro "Persona" del encabezado: todas las personas medidas, ordenadas por nombre
    const opcionesPersona = useMemo(() => personas.map(p => p.nombre).sort((a, b) => a.localeCompare(b)), [personas]);
    const porPersona = useMemo(() => {
        // Con filtro de planta, una persona solo aparece si esa planta es su planta OFICIAL (un supervisor de Calidad no
        // sale bajo MS/FV aunque ejecute allí: los de calidad se miden solo como Calidad)
        const plantasFiltro = selPlanta ? [selPlanta] : plantasSel;
        return personas
            .filter(p => rol === 'todos' || p.rol === rol)
            .filter(p => !plantasFiltro.length || plantasOficiales(p.nombre).some(x => plantasFiltro.includes(x)))
            .map(p => ({ key: p.nombre, nombre: p.nombre, rol: p.rol, ...categoria({ ...cruce('persona'), persona: p.nombre }) }))
            .filter(x => x.valor !== null).sort((a, b) => b.valor! - a.valor!);
    },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [personas, rol, historico, cuposApp, rrcApp, teApp, eeApp, selHerr, selPlanta, selPeriodo, sel, mesSeg, plantasSel, anios, meses, semanasSel, diasSel]);

    // Tarjetas: periodos fijos (hoy, semana, mes y año en curso) con el filtro cruzado; la general con los filtros
    const kpiDe = (pasa: (o: Obs) => boolean) => resumen(observaciones(cruce()).filter(pasa));
    const semHoy = semanaDe(hoy).clave;
    const general = resumen(obsGeneral.filter(enSel));
    const kpis = [
        { titulo: 'Hoy', ...kpiDe(o => !o.hist && o.fecha === hoy) },
        { titulo: `Semana ${Number(semHoy.slice(6))}`, ...kpiDe(o => o.semana === semHoy) },
        { titulo: MESES[Number(hoy.slice(5, 7)) - 1], ...kpiDe(o => anclaPeriodo(o).slice(0, 7) === hoy.slice(0, 7)) },
        { titulo: `Acumulado ${anioActual}`, ...kpiDe(o => anclaPeriodo(o).slice(0, 4) === String(anioActual)) }
    ];

    const chips = [
        sel && { texto: nombreGran(sel.key, sel.gran), quitar: () => { setSel(null); if (sel.gran === 'mes') setMesSeg(null); } },
        mesSeg && sel?.gran !== 'mes' && { texto: `Mes: ${nombreGran(mesSeg, 'mes')}`, quitar: () => setMesSeg(null) },
        selHerr && { texto: nombreHerramienta(selHerr), quitar: () => setSelHerr(null) },
        selPlanta && { texto: selPlanta === SIN_PLANTA ? SIN_PLANTA : nombrePlanta(selPlanta), quitar: () => setSelPlanta(null) },
        selPersona && { texto: selPersona, quitar: () => setSelPersona(null) }
    ].filter(Boolean) as { texto: string; quitar: () => void }[];
    // Detalle de lo calificado: cada vez exigida (app: ejecutada o no) y las semanas del histórico del Excel por persona,
    // con los filtros del encabezado, la columna elegida (semana, día o mes) y los filtros cruzados (herramienta,
    // planta, persona)
    const detalle = useMemo(() => {
        const filas: { fecha: string; semana: string; persona: string; rol: string; herr: string; planta: string; resultado: string; ok: boolean | null; hist: boolean; te?: number; plantas?: string[]; extra?: boolean; valor?: number; recuperada?: boolean }[] = [];
        const dm = (f: string) => f.split('-').reverse().slice(0, 2).join('/');
        const plantas = selPlanta ? [selPlanta] : plantasSel;
        cuposApp.forEach(c => {
            const sm = semanaDe(c.fecha);
            const o = { fecha: c.fecha, semana: sm.clave, viernes: sm.viernes, hist: false } as Obs;
            if (!pasaPeriodo(o) || !enSel(o)) return;
            if (selHerr && c.herr !== selHerr) return;
            if (!enPlantas(c.plantas, plantas)) return;
            if (selPersona && norm(c.persona) !== norm(selPersona)) return;
            if (oculta(c.persona)) return;
            filas.push({ fecha: c.fecha, semana: `S${sm.semana}`, persona: c.persona, rol: c.rolP, herr: nombreHerramienta(c.herr), planta: c.plantas.join(', ') || SIN_PLANTA, plantas: c.plantas.length ? c.plantas : [SIN_PLANTA],
                resultado: c.extra ? (c.recupera ? `Ejecutada (de más · recupera la del ${dm(c.recupera)})` : 'Ejecutada (de más)')
                    : c.recuperadaCon ? `No ejecutada · recuperada ${Math.round(c.ejec * 100)} % (con la del ${dm((c.recuperadaCon || '').split(',').pop()!.trim())})` : c.ejec === 1 ? 'Ejecutada' : 'No ejecutada',
                ok: c.extra || c.ejec === 1 ? true : c.ejec > 0 ? null : false, hist: false, extra: !!c.extra, valor: c.extra ? 0 : c.ejec, recuperada: !c.extra && !!c.recuperadaCon });
        });
        historico.forEach(h => {
            if (h.nivel !== 'persona' || !h.persona) return;
            const sm = semanaDe(h.fecha);
            const o = { fecha: sm.viernes, semana: sm.clave, viernes: sm.viernes, hist: true } as Obs;
            if (!pasaPeriodo(o) || !enSel(o)) return;
            if (selHerr && (h.herramienta || null) !== selHerr) return;
            if (plantas.length) return; // el histórico por persona no tiene planta
            if (selPersona && norm(h.persona) !== norm(selPersona)) return;
            filas.push({ fecha: sm.viernes, semana: `S${sm.semana}`, persona: titulo(h.persona), rol: h.rol || '—', herr: h.herramienta ? nombreHerramienta(h.herramienta) : 'Todas (Excel)',
                planta: '—', resultado: `${Number(h.cumplimiento).toFixed(1)} %`, ok: h.cumplimiento >= META_SP ? true : h.cumplimiento < LIM_INF ? false : null, hist: true });
        });
        if (!selHerr || selHerr === 'TE') {
            const plts = selPersona ? plantasDeLaPersona(selPersona, plantas) : plantas;
            if (!(selPersona && !plts.length)) teApp.forEach(x => {
                const sm = semanaDe(x.fecha);
                const o = { fecha: x.fecha, semana: x.semana, viernes: sm.viernes, hist: false } as Obs;
                if (!pasaPeriodo(o) || !enSel(o)) return;
                if (plts.length && !plts.includes(x.planta)) return;
                if (selPersona && !herrPlantaAplica('TE', selPersona, x.fecha)) return;
                if (selPersona && ausenteSemana(selPersona, sm.viernes)) return;  // ausente toda la semana: no se le mide
                const f1 = (v: number | null) => (v == null ? '—' : `${v.toFixed(1)} %`);
                filas.push({ fecha: x.fecha, semana: `S${sm.semana}`, persona: selPersona || '—', rol: selPersona ? (rolSPpersona.get(norm(selPersona)) || 'Planta') : 'Planta', herr: nombreHerramienta('TE'), planta: x.planta, plantas: [x.planta],
                    resultado: `${f1(x.te)} (cobertura ${f1(x.cobertura)} · calidad HDT ${f1(x.calidad)})${selPersona ? ' · planta' : ''}`, ok: x.te! >= META_SP ? true : x.te! < LIM_INF ? false : null, hist: false, te: x.te! });
            });
        }
        if (!selHerr || selHerr === 'EE') {
            const f1 = (v: number | null) => (v == null ? '—' : `${v.toFixed(1)} %`);
            if (selPersona) {
                // EE por rol de la persona (supervisor = operarios directos; jefe/director = promedio de plantas), congelado por semana
                const rolP = rolSPpersona.get(norm(selPersona)) || 'Planta';
                semanasApp.forEach(s => {
                    if (!herrPlantaAplica('EE', selPersona, s.viernes)) return;
                    if (ausenteSemana(selPersona, s.viernes)) return;  // ausente toda la semana: no se le mide
                    const { ee, detalle: detEE } = eeDePersona(selPersona, s.clave, plantas);
                    if (ee == null) return;
                    const sm = semanaDe(s.viernes);
                    const o = { fecha: s.viernes, semana: s.clave, viernes: s.viernes, hist: false } as Obs;
                    if (!pasaPeriodo(o) || !enSel(o)) return;
                    filas.push({ fecha: s.viernes, semana: `S${sm.semana}`, persona: selPersona, rol: rolP, herr: nombreHerramienta('EE'), planta: '—', plantas: [],
                        resultado: `${f1(ee)} (${detEE})`, ok: ee >= META_SP ? true : ee < LIM_INF ? false : null, hist: false, te: ee });
                });
            } else eeApp.forEach(x => {
                const sm = semanaDe(x.fecha);
                const o = { fecha: x.fecha, semana: x.semana, viernes: sm.viernes, hist: false } as Obs;
                if (!pasaPeriodo(o) || !enSel(o)) return;
                if (plantas.length && !plantas.includes(x.planta)) return;
                filas.push({ fecha: x.fecha, semana: `S${sm.semana}`, persona: '—', rol: 'Planta', herr: nombreHerramienta('EE'), planta: x.planta, plantas: [x.planta],
                    resultado: `${f1(x.ee)} (${x.en_l ?? '—'} de ${x.operarios ?? '—'} operarios en L/U)`, ok: x.ee! >= META_SP ? true : x.ee! < LIM_INF ? false : null, hist: false, te: x.ee! });
            });
        }
        return filas.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.persona.localeCompare(b.persona) || a.herr.localeCompare(b.herr));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cuposApp, teApp, eeApp, historico, oculta, sel, mesSeg, selHerr, selPlanta, selPersona, plantasSel, anios, meses, semanasSel, diasSel]);
    type Conteo = { exig: number; ejec: number; pcts?: number[]; extra?: number; puntos?: number }
    const resumenDe = (clave: (f: typeof detalle[number]) => string | string[]) => {
        const m = new Map<string, { exigidas: number; ejecutadas: number; realizadas: number; puntos: number; hist: number[]; adicionales: number; herr: Map<string, Conteo>; pers: Map<string, Conteo>; fechas: Set<string>; roles: Set<string>; plantas: Set<string> }>();
        detalle.forEach(f => { ([] as string[]).concat(clave(f)).forEach(k => {
            if (!k || k === '—') return;
            if (!m.has(k)) m.set(k, { exigidas: 0, ejecutadas: 0, realizadas: 0, puntos: 0, hist: [], adicionales: 0, herr: new Map(), pers: new Map(), fechas: new Set(), roles: new Set(), plantas: new Set() });
            const x = m.get(k)!;
            if (f.rol && f.rol !== '—') x.roles.add(f.rol);
            if (f.hist) { x.hist.push(parseFloat(f.resultado)); return; }
            if (f.te != null) {
                const h = x.herr.get(f.herr) || { exig: 0, ejec: 0, pcts: [] }; (h.pcts ||= []).push(f.te); x.herr.set(f.herr, h);
                (f.plantas || []).forEach(p => x.plantas.add(p));
                return;
            }
            if (f.extra) {
                // Adicional: se ve en ejecutadas y fechas, pero no cambia lo exigido ni el cumplimiento
                x.adicionales += 1; x.fechas.add(f.fecha);
                const ha = x.herr.get(f.herr) || { exig: 0, ejec: 0 }; ha.extra = (ha.extra || 0) + 1; x.herr.set(f.herr, ha);
                const pa = x.pers.get(f.persona) || { exig: 0, ejec: 0 }; pa.extra = (pa.extra || 0) + 1; x.pers.set(f.persona, pa);
                (f.plantas || []).forEach(p => x.plantas.add(p));
                return;
            }
            // puntos: lo que vale para el cumplimiento (1 hecha, 0,5 recuperada con una de más, 0 no hecha)
            // Una semana recuperada cuenta como cumplida (para el % y "No ejec"), pero NO es una ejecución real:
            // la hizo una "de más" (ya contada en adicionales) y su fecha es el viernes de la semana (fechaFalta),
            // no una ejecución verdadera. Por eso no suma a "Realizadas" ni aporta su fecha.
            const pts = f.valor ?? (f.ok ? 1 : 0);
            const cumplida = !!f.ok;                       // semana al 100 % (por ejecución propia o recuperada)
            const realizada = cumplida && !f.recuperada;   // ejecución real en su propia semana (con fecha real)
            x.exigidas += 1; x.puntos += pts;
            if (cumplida) x.ejecutadas += 1;               // para "No ejec" = exigidas − semanas cumplidas
            if (realizada) { x.realizadas += 1; x.fechas.add(f.fecha); } // + adicionales = "Realizadas"
            const h = x.herr.get(f.herr) || { exig: 0, ejec: 0 }; h.exig += 1; h.puntos = (h.puntos || 0) + pts; if (realizada) h.ejec += 1; x.herr.set(f.herr, h);
            const pe = x.pers.get(f.persona) || { exig: 0, ejec: 0 }; pe.exig += 1; pe.puntos = (pe.puntos || 0) + pts; if (realizada) pe.ejec += 1; x.pers.set(f.persona, pe);
            (f.plantas || []).forEach(p => x.plantas.add(p));
        }); });
        return [...m.entries()].map(([nombre, x]) => {
            // Con TE (un % por planta): promedio de las herramientas, cada una con su %; sin TE, ejecutadas ÷ exigidas
            const pctsTE = [...x.herr.values()].flatMap(h => h.pcts || []);
            const pctHerr = (h: Conteo) => (h.pcts?.length ? promedio(h.pcts)! : h.exig ? ((h.puntos ?? h.ejec) / h.exig) * 100 : 0);
            const pct = pctsTE.length ? promedio([...x.herr.values()].map(pctHerr))! : x.exigidas ? (x.puntos / x.exigidas) * 100 : (promedio(x.hist) ?? 0);
            const personas = [...x.pers.entries()].map(([n, c]) => ({ n, ...c, cumple: c.exig > 0 && ((c.puntos ?? c.ejec) / c.exig) * 100 >= META_SP }))
            return {
                nombre, exigidas: x.exigidas, ejecutadas: x.ejecutadas, realizadas: x.realizadas, adicionales: x.adicionales, pct, cumple: pct >= META_SP, soloExcel: !x.exigidas && !pctsTE.length,
                herramientas: [...x.herr.entries()].map(([n, c]) => ({ n, ...c })).sort((a, b) => a.n.localeCompare(b.n)),
                fechas: [...x.fechas].sort().reverse(),
                personas, personasNoCumplen: personas.filter(q => !q.cumple).map(q => q.n).sort(),
                rol: [...x.roles].join(', '), plantas: [...x.plantas].sort().join(', ')
            };
        }).sort((a, b) => a.pct - b.pct || a.nombre.localeCompare(b.nombre));
    };
    const resumenPersona = useMemo(() => resumenDe(f => f.persona),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [detalle]);
    // Por herramienta: solo lo exigido en la app (el histórico del Excel por persona no separa herramientas)
    const resumenHerramienta = useMemo(() => resumenDe(f => (f.hist ? '' : f.herr)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [detalle]);
    const resumenPlanta = useMemo(() => resumenDe(f => (f.hist ? [] : f.plantas || [])),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [detalle]);
    // Filtros de columna estilo Excel (como el Gestor de Mantenimiento) para las tablas resumen (persona/planta/herramienta)
    const [filtrosTabla, setFiltrosTabla] = useState<Record<string, Record<string, string[]>>>({});
    const [ordenTabla, setOrdenTabla] = useState<Record<string, Orden>>({});
    const setFiltroTabla = (tipo: string, col: string, v: string[]) => setFiltrosTabla(s => ({ ...s, [tipo]: { ...(s[tipo] || {}), [col]: v } }));
    const colResVal = (f: any, col: string): string => {
        switch (col) {
            case 'nombre': return f.nombre;
            case 'rolplanta': return [f.rol, f.plantas].filter(Boolean).join(' · ') || '—';
            case 'estado': return f.cumple ? 'Cumple' : 'No cumple';
            case 'exigidas': return String(f.exigidas || 0);
            case 'ejecutadas': return String(f.exigidas || f.adicionales ? f.realizadas + f.adicionales : 0);
            case 'noejec': return String(f.exigidas ? f.exigidas - f.ejecutadas : 0);
            case 'cumplimiento': return `${f.pct.toFixed(1)} %`;
            // Detalle de lo calificado
            case 'fecha': return f.fecha ? f.fecha.split('-').reverse().join('/') : '';
            case 'semana': return f.semana || '';
            case 'persona': return f.persona || '';
            case 'rol': return f.rol || '';
            case 'herr': return f.herr || '';
            case 'planta': return f.planta || '';
            case 'resultado': return f.resultado || '';
            default: return '';
        }
    };
    const colResSort = (f: any, col: string): number | string => {
        switch (col) {
            case 'exigidas': return f.exigidas || 0;
            case 'ejecutadas': return f.exigidas || f.adicionales ? f.realizadas + f.adicionales : 0;
            case 'noejec': return f.exigidas ? f.exigidas - f.ejecutadas : 0;
            case 'cumplimiento': return f.pct;
            case 'estado': return f.cumple ? 1 : 0;
            case 'fecha': return f.fecha || '';
            case 'semana': return f.semana || '';
            default: return colResVal(f, col).toLowerCase();
        }
    };
    const aplicarTabla = <T,>(tipo: string, filas: T[]): T[] => {
        const fl = filtrosTabla[tipo] || {};
        let r = filas.filter(f => Object.keys(fl).every(col => !fl[col]?.length || fl[col].includes(colResVal(f, col))));
        const o = ordenTabla[tipo];
        if (o) r = [...r].sort((a, b) => { const va = colResSort(a, o.col), vb = colResSort(b, o.col); const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb)); return o.dir === 'asc' ? c : -c; });
        return r;
    };
    const valoresTabla = (tipo: string, col: string, filas: any[]): { valor: string; n: number }[] => {
        const fl = filtrosTabla[tipo] || {};
        const m = new Map<string, number>();
        filas.forEach(f => { for (const c of Object.keys(fl)) if (c !== col && fl[c]?.length && !fl[c].includes(colResVal(f, c))) return; const v = colResVal(f, col); m.set(v, (m.get(v) || 0) + 1); });
        const arr = [...m.entries()].map(([valor, n]) => ({ valor, n }));
        if (['exigidas', 'ejecutadas', 'noejec', 'cumplimiento'].includes(col)) arr.sort((a, b) => parseFloat(a.valor) - parseFloat(b.valor));
        else arr.sort((a, b) => a.valor.localeCompare(b.valor));
        return arr;
    };

    const [buscaDetalle, setBuscaDetalle] = useState('');
    const detalleVisible = useMemo(() => {
        const t = norm(buscaDetalle);
        return t ? detalle.filter(f => [f.persona, f.herr, f.planta, f.resultado, f.rol].some(v => norm(v).includes(t))) : detalle;
    }, [detalle, buscaDetalle]);
    // Con los filtros de columna aplicados (además de la búsqueda)
    const detalleFiltrado = useMemo(() => aplicarTabla('detalle', detalleVisible),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [detalleVisible, filtrosTabla, ordenTabla]);

    // Resumen semana × herramienta de la persona elegida (opción A): exigidas, hechas, recuperadas, de más, % y qué quedó
    // sin hacer. Así se revisa, una a una, semana con novedades. Respeta los mismos filtros del encabezado y las gráficas.
    const desglosePersona = useMemo(() => {
        if (!selPersona) return { filas: [] as ResumenPersonaFila[], porSemana: new Map<string, number | null>() };
        const plantas = selPlanta ? [selPlanta] : plantasSel;
        const g = new Map<string, ResumenPersonaFila>();
        cuposApp.forEach(c => {
            const sm = semanaDe(c.fecha);
            const o = { fecha: c.fecha, semana: sm.clave, viernes: sm.viernes, hist: false } as Obs;
            if (!pasaPeriodo(o) || !enSel(o)) return;
            if (selHerr && c.herr !== selHerr) return;
            if (!enPlantas(c.plantas, plantas)) return;
            if (norm(c.persona) !== norm(selPersona)) return;
            if (oculta(c.persona)) return;
            const k = `${sm.clave}|${c.herr}`;
            if (!g.has(k)) g.set(k, { clave: sm.clave, semana: `S${sm.semana}`, viernes: sm.viernes, herrCod: c.herr, herr: nombreHerramienta(c.herr), exigidas: 0, ejec: 0, hechas: 0, recuperadas: 0, demas: 0, sinHacer: [], recuperadasF: [], pct: null });
            const x = g.get(k)!;
            if (c.extra) { x.demas += 1; return; }
            x.exigidas += 1; x.ejec += c.ejec;
            if (c.recuperadaCon) { const ds = c.recuperadaCon.split(',').map(s => s.trim()).filter(Boolean); x.recuperadas += ds.length; x.recuperadasF.push(...ds); }
            else if (c.ejec >= 1) x.hechas += 1;
            else x.sinHacer.push(c.fecha);
        });
        const filas: ResumenPersonaFila[] = [...g.values()].map(x => ({ ...x, pct: x.exigidas ? (x.ejec / x.exigidas) * 100 : null }));
        // TE y EE (por planta): se le atribuyen a la persona el % de SUS plantas (promedio si tiene varias), si aplica a su rol
        const plts = plantasDeLaPersona(selPersona, plantas);
        const addHerrPlanta = (cod: 'TE' | 'EE', app: { semana: string; planta: string; fecha: string; te?: number | null; ee?: number | null }[]) => {
            if ((selHerr && selHerr !== cod) || !plts.length) return;
            const porSem = new Map<string, { clave: string; semana: string; viernes: string; vals: number[]; det: string[] }>();
            app.forEach(x => {
                if (!plts.includes(x.planta) || !herrPlantaAplica(cod, selPersona, x.fecha)) return;
                const sm = semanaDe(x.fecha);
                if (ausenteSemana(selPersona, sm.viernes)) return;  // ausente toda la semana: no se le mide
                const o = { fecha: x.fecha, semana: x.semana, viernes: sm.viernes, hist: false } as Obs;
                if (!pasaPeriodo(o) || !enSel(o)) return;
                const v = cod === 'TE' ? x.te : x.ee;
                if (v == null) return;
                if (!porSem.has(x.semana)) porSem.set(x.semana, { clave: x.semana, semana: `S${sm.semana}`, viernes: sm.viernes, vals: [], det: [] });
                const e = porSem.get(x.semana)!; e.vals.push(v); e.det.push(`${x.planta} ${Math.round(v)} %`);
            });
            porSem.forEach(e => filas.push({
                clave: e.clave, semana: e.semana, viernes: e.viernes, herrCod: cod, herr: nombreHerramienta(cod),
                exigidas: 0, ejec: 0, hechas: 0, recuperadas: 0, demas: 0, sinHacer: [], recuperadasF: [],
                pct: e.vals.length ? e.vals.reduce((a, b) => a + b, 0) / e.vals.length : null, porPlanta: true, detalle: e.det.join(' · '),
            }));
        };
        addHerrPlanta('TE', teApp);
        // EE por rol: supervisor → sus operarios directos; jefe → promedio de sus plantas; director → todas; un valor por semana
        if (!selHerr || selHerr === 'EE') {
            semanasApp.forEach(s => {
                if (!herrPlantaAplica('EE', selPersona, s.viernes)) return;
                if (ausenteSemana(selPersona, s.viernes)) return;  // ausente toda la semana: no se le mide
                const { ee, detalle: detEE } = eeDePersona(selPersona, s.clave, plantas);
                if (ee == null) return;
                const sm = semanaDe(s.viernes);
                const o = { fecha: s.viernes, semana: s.clave, viernes: s.viernes, hist: false } as Obs;
                if (!pasaPeriodo(o) || !enSel(o)) return;
                filas.push({ clave: s.clave, semana: `S${sm.semana}`, viernes: s.viernes, herrCod: 'EE', herr: nombreHerramienta('EE'), exigidas: 0, ejec: 0, hechas: 0, recuperadas: 0, demas: 0, sinHacer: [], recuperadasF: [], pct: ee, porPlanta: true, detalle: detEE });
            });
        }
        const sem = new Map<string, number[]>();
        filas.forEach(f => { if (f.pct == null) return; if (!sem.has(f.clave)) sem.set(f.clave, []); sem.get(f.clave)!.push(f.pct); });
        const porSemana = new Map<string, number | null>([...sem.entries()].map(([k, v]) => [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null]));
        filas.sort((a, b) => b.viernes.localeCompare(a.viernes) || a.herr.localeCompare(b.herr));
        return { filas, porSemana };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cuposApp, teApp, eeApp, eePlantaHoy, eeSupHoy, eePlantaPorSemana, eeSupPorSemana, semanasApp, selPersona, selHerr, selPlanta, plantasSel, sel, mesSeg, anios, meses, semanasSel, diasSel, oculta, versiones, reglas]);

    const quitarTodo = () => { setMesSeg(null); setSelPeriodo(null); setSelHerr(null); setSelPlanta(null); setSelPersona(null); };
    // Borrar filtros: lo elegido en las gráficas y los filtros del encabezado (el año vuelve al año en curso)
    const hayFiltros = !!(mesSeg || sel || selHerr || selPlanta || selPersona || plantasSel.length || meses.length || semanasSel.length || diasSel.length || rol !== 'todos' || anios.length !== 1 || anios[0] !== anioActual);
    const borrarFiltros = () => { quitarTodo(); setPlantasSel([]); setAnios([anioActual]); setMeses([]); setSemanasSel([]); setDiasSel([]); setRol('todos'); };

    const cargador = <div className="h-full flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
    const vacio = (t: string) => <div className="h-full flex items-center justify-center text-xs font-bold text-slate-500 text-center px-4">{t}</div>;
    // Títulos: lo elegido en las gráficas y, si no hay planta elegida en la gráfica, las plantas del filtro
    const plantasTitulo = selPlanta ? (selPlanta === SIN_PLANTA ? SIN_PLANTA : nombrePlanta(selPlanta)) : plantasSel.length ? (plantasSel.length > 2 ? `${plantasSel.length} plantas` : plantasSel.map(nombrePlanta).join(' + ')) : null;
    const sufijo = [selHerr && nombreHerramienta(selHerr), plantasTitulo, selPersona].filter(Boolean).join(' · ');

    // Barras en el tiempo (mes, semana o día): clic en una columna la elige como filtro
    const graficaTiempo = (cols: ReturnType<typeof columnasDe>, g: Gran) => {
      const tope = topeEje(cols.map(c => c.valor));
      return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cols.map(c => ({ ...c, colectivo: true }))} margin={{ top: 22, right: 4, left: 54, bottom: 0 }} style={{ cursor: 'pointer' }}
                onClick={(e: any) => {
                    const idx = e?.activeIndex != null ? Number(e.activeIndex) : NaN;
                    const col = Number.isInteger(idx) ? cols[idx] : cols.find(c => c.label === String(e?.activeLabel));
                    if (!col) return;
                    const quitar = !!sel && sel.key === col.key && sel.gran === g;
                    setSel(quitar ? null : { key: col.key, gran: g });
                    if (g === 'mes') setMesSeg(quitar ? null : col.key);
                }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: cols.length > 24 ? 8 : 10 }} interval={cols.length > 60 ? 'preserveStartEnd' : 0} />
                <YAxis tick={{ fontSize: 9 }} width={32} domain={[0, tope]} allowDataOverflow tickFormatter={v => `${v}%`} />
                <Tooltip content={<TooltipFlotante />} cursor={{ fill: '#f1f5f9' }} wrapperStyle={{ visibility: 'visible' }} />
                <ReferenceLine y={LIM_SUP} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5}
                    label={{ value: `Sup. ${LIM_SUP}%`, position: 'left', offset: 34, fill: COLOR_META, fontSize: 9, fontWeight: 800 }} />
                <ReferenceLine y={LIM_INF} stroke={COLOR_LIM_INF} strokeDasharray="4 4" strokeWidth={1.5}
                    label={{ value: `Inf. ${LIM_INF}%`, position: 'left', offset: 34, fill: COLOR_LIM_INF, fontSize: 9, fontWeight: 800 }} />
                <Bar dataKey="valor" radius={[4, 4, 0, 0]} isAnimationActive={false} cursor="pointer" maxBarSize={48}>
                    {cols.map(c => <Cell key={c.key} fill={colorColectivo(c.valor)} fillOpacity={sel && sel.gran === g && sel.key !== c.key ? 0.3 : mesSeg && g === 'mes' && c.key !== mesSeg ? 0.3 : 1} />)}
                    <LabelList dataKey="valor" position="top" content={(p: any) => {
                        if (p.value == null || (cols.length > 60 && p.index % 2 === 1)) return null;
                        return <text x={p.x + p.width / 2} y={p.y - 5} textAnchor="middle" fontSize={cols.length > 24 ? 7.5 : cols.length > 20 ? 8 : 10} fontWeight={800} fill="#334155">{Number(p.value).toFixed(cols.length > 20 ? 0 : 1)}</text>;
                    }} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
      );
    };

    // Barras horizontales de una categoría: clic = filtro cruzado; la elegida queda resaltada
    const barrasCategoria = (datos: any[], sel: string | null, onSel: (k: string | null) => void, anchoEje = 128) => {
      const tope = topeEje(datos.map(d => d.valor));
      return (
        <ResponsiveContainer width="100%" height="100%" debounce={80} style={{ overflow: 'hidden' }}>
            <BarChart data={datos.map(d => ({ ...d, colectivo: true }))} layout="vertical" margin={{ top: 4, right: 44, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                <XAxis type="number" domain={[0, tope]} allowDataOverflow tick={{ fontSize: 9 }} tickFormatter={v => `${v}%`} />
                <YAxis type="category" dataKey="nombre" width={anchoEje} tick={{ fontSize: 10, fill: '#334155' }} interval={0} />
                <Tooltip content={<TooltipFlotante />} cursor={{ fill: '#f1f5f9' }} wrapperStyle={{ visibility: 'visible' }} />
                {/* Límites del semáforo, como en las gráficas en el tiempo: verde ≥ superior, amarillo entre límites, rojo < inferior */}
                <ReferenceLine x={LIM_SUP} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} />
                <ReferenceLine x={LIM_INF} stroke={COLOR_LIM_INF} strokeDasharray="4 4" strokeWidth={1.5} />
                <Bar dataKey="valor" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} cursor="pointer"
                    onClick={(d: any) => { const k = d?.payload?.key ?? d?.key; if (k) onSel(sel === k ? null : k); }}>
                    {datos.map(d => <Cell key={d.key} fill={colorColectivo(d.valor)} fillOpacity={sel && sel !== d.key ? 0.3 : 1} />)}
                    <LabelList dataKey="valor" position="right" formatter={(v: any) => (v == null ? 'sin dato' : `${Number(v).toFixed(1)}%`)} style={{ fontSize: 10, fontWeight: 800, fill: '#334155' }} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
      );
    };

    return (
        <section ref={seccionRef} className={`relative bg-white shadow-sm border border-[#e2ded5] ${pantallaCompleta ? 'rounded-none p-4 overflow-y-auto' : 'rounded-2xl p-3.5 sm:p-4'}`}>
            {/* Pantalla completa: solo el ícono, fijo en la esquina superior derecha del recuadro */}
            <button type="button" onClick={alternarPantallaCompleta}
                className="absolute top-3 right-3 z-20 p-1.5 bg-white border border-[#e2ded5] hover:bg-[#F6F3EE] text-[#324354] rounded-lg shadow-2xs"
                title={pantallaCompleta ? 'Salir de pantalla completa' : 'Ver en pantalla completa (para presentar en TV o reunión)'}>
                {pantallaCompleta ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            {/* Alto de cada gráfica: con alto fijo, lo que queda después del encabezado, las tarjetas y los títulos, repartido en 2 filas.
                En pantalla completa se ignora el alto fijo y se usa toda la pantalla, para que las gráficas se vean grandes en el TV. */}
            <div className="space-y-2" style={{ ['--sp-h' as string]: pantallaCompleta ? 'max(260px, calc((100dvh - 300px) / 2))' : altoPx ? `${Math.max(120, Math.floor((altoPx - 214) / 2))}px` : 'max(220px, calc((100dvh - 346px) / 2))' } as React.CSSProperties}>
                {/* Encabezado: título y acción a la izquierda, filtros a la derecha */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100 text-xs">
                    <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h2 className="text-base font-black text-[#324354] whitespace-nowrap">Cumplimiento Sistema de Producción</h2>
                        {/* Reglas de medición: a quién aplica cada herramienta, metas y cálculo */}
                        <a href="/sistema-produccion/reglas"
                            className="px-2 py-0.5 bg-white border border-[#e2ded5] hover:bg-[#F6F3EE] text-[#324354] rounded-lg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                            title="Ver las reglas con las que se mide el cumplimiento">
                            <BookOpenCheck className="w-3.5 h-3.5" /> Reglas de Medición del Sistema
                        </a>
                        <button type="button" onClick={borrarFiltros} disabled={!hayFiltros}
                            className="px-2 py-0.5 bg-white border border-[#e2ded5] hover:bg-[#F6F3EE] text-[#324354] rounded-lg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap disabled:opacity-40 disabled:cursor-default"
                            title="Quita lo elegido en las gráficas y los filtros Planta, Mes, Semana y Día (el año vuelve al año en curso)">
                            <Eraser className="w-3.5 h-3.5" /> Borrar filtros
                        </button>
                        <button type="button" onClick={() => setEjeAjustado(v => !v)}
                            className="px-2 py-0.5 bg-white border border-[#e2ded5] hover:bg-[#F6F3EE] text-[#324354] rounded-lg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                            title={ejeAjustado ? 'El eje se acerca a los datos (valores bajos se ven mejor). Clic para fijarlo en 0–100 %.' : 'El eje va de 0 a 100 %. Clic para acercarlo a los datos.'}>
                            <Ruler className="w-3.5 h-3.5" /> {ejeAjustado ? 'Eje ajustado' : 'Eje 0–100 %'}
                        </button>
                        {/* Chips de lo que se está filtrando: en el encabezado, no en una fila aparte, para no gastar alto */}
                        {chips.length > 0 && chips.map(c => (
                            <button key={c.texto} onClick={c.quitar} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#324354] text-white text-[11px] font-bold hover:bg-[#25323f] whitespace-nowrap" title="Quitar este filtro">
                                <span className="capitalize">{c.texto}</span> <X className="w-3 h-3" />
                            </button>
                        ))}
                        {chips.length > 1 && <button onClick={quitarTodo} className="text-[11px] font-bold text-slate-500 hover:text-[#324354] underline whitespace-nowrap">Quitar todo</button>}
                        {!loading && sinPersona > 0 && (
                            <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap" title="Ejecuciones de Hora-Hora, OPT, OPT Sistémica, Bitácora o asistencias a la RRC de personas que no están en las Reglas de Medición (no tienen frecuencia exigida)">
                                · {sinPersona} ejec. fuera de las Reglas no se cuentan
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-start gap-1.5 w-full lg:w-auto">
                        <FiltroPbi compacto titulo="Planta" seleccion={plantasSel} opciones={PLANTAS_SP.map(p => ({ value: p.value, label: `${p.value} · ${p.label}` }))}
                            onChange={v => { setPlantasSel(v); setSelPlanta(null); }} onBorrar={() => { setPlantasSel([]); setSelPlanta(null); }} puedeBorrar={plantasSel.length > 0} />
                        <FiltroPbi compacto titulo="Año" seleccion={anios.map(String)} opciones={aniosDisponibles.map(a => ({ value: String(a), label: String(a) }))} onChange={cambiarAnios} onBorrar={() => cambiarAnios([])} puedeBorrar={anios.length > 0} />
                        <FiltroPbi compacto titulo="Mes" seleccion={meses.map(String)} opciones={MESES.map((m, i) => ({ value: String(i + 1), label: m }))} onChange={cambiarMeses} onBorrar={() => cambiarMeses([])} puedeBorrar={meses.length > 0} />
                        <FiltroPbi compacto titulo="Semana" seleccion={semanasSel} opciones={opcionesSemana} onChange={cambiarSemanas} onBorrar={() => cambiarSemanas([])} puedeBorrar={semanasSel.length > 0} />
                        <FiltroPbi compacto titulo="Día" seleccion={diasSel} opciones={opcionesDia} onChange={cambiarDias} onBorrar={() => cambiarDias([])} puedeBorrar={diasSel.length > 0} />
                        {/* Persona: buscador de una sola persona (escribir para autocompletar); equivale a hacer clic en su barra */}
                        <BuscadorPersona value={selPersona} opciones={opcionesPersona} onChange={setSelPersona} />
                    </div>
                </div>

                {errores.length > 0 && (
                    <div className="p-2.5 bg-red-50 border border-red-300 rounded-xl text-xs font-bold text-red-800 space-y-0.5">
                        {errores.map(e => <p key={e} className="flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {e}</p>)}
                    </div>
                )}
                {/* Tarjetas: la general (filtros) y los periodos de medición: día, semana, mes y acumulado del año */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    <div className="col-span-2 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex flex-col justify-between min-w-0">
                        <span className="flex items-center justify-between gap-1">
                            <span className="text-[8px] font-bold uppercase truncate text-slate-500">Cumplimiento {sufijo ? `· ${sufijo}` : 'FIRPLAK'}{sel ? ` · ${nombreGran(sel.key, sel.gran)}` : ''}{mesSeg && sel?.gran !== 'mes' ? ` · ${nombreGran(mesSeg, 'mes')}` : ''}</span>
                            <span className="text-[8px] font-black px-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap" title={`Límite superior ${LIM_SUP} % · inferior ${LIM_INF} % (cumplimiento colectivo)`}>Sup. {LIM_SUP}% · Inf. {LIM_INF}%</span>
                        </span>
                        <span className="flex items-baseline justify-between gap-1">
                            <span className="text-lg sm:text-xl font-black leading-tight" style={{ color: colorColectivo(general.valor) }}>{loading ? '…' : pct(general.valor)}</span>
                            {!loading && <span className="text-[9px] font-bold text-slate-400 whitespace-nowrap">{general.programadas > 0 ? `${general.ejecutadas} realizadas · ${general.programadas} exigidas${general.recuperadas ? ` · ${general.recuperadas} recuperada(s)` : ''}` : general.semanas ? `${general.semanas} semana(s)` : 'sin datos'}</span>}
                        </span>
                    </div>
                    {kpis.map(k => (
                        <div key={k.titulo} className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex flex-col justify-between min-w-0"
                            title={k.programadas ? `${k.ejecutadas} realizadas · ${k.programadas} exigidas${k.recuperadas ? ` · ${k.recuperadas} recuperada(s)` : ''}` : k.conHistorico ? 'Histórico (medición manual hasta la semana 43 de 2026)' : 'Sin ejecuciones exigidas en el periodo'}>
                            <span className="text-[8px] font-bold uppercase truncate text-slate-500">{k.titulo}</span>
                            <span className="flex items-baseline justify-between gap-1">
                                <span className="text-sm sm:text-base font-black leading-tight" style={{ color: colorColectivo(k.valor) }}>{loading ? '…' : pct(k.valor)}</span>
                                {!loading && k.programadas > 0 && <span className="text-[8px] font-bold text-slate-400 whitespace-nowrap">{k.ejecutadas}/{k.programadas}</span>}
                            </span>
                        </div>
                    ))}
                </div>

                {/* Fila 1 (como Calidad MS): mensual a la izquierda y seguimiento diario / semanal a la derecha.
                    Clic en una columna filtra herramienta, planta y persona por ese periodo. */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                    <div className="lg:col-span-5 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <h3 className="min-w-0 truncate text-xs sm:text-sm font-black text-slate-800 mb-1.5">Cumplimiento {sufijo || 'FIRPLAK'} por Mes</h3>
                        <div className="h-[var(--sp-h)] w-full">
                            {loading ? cargador : !columnasMes.length ? vacio('Sin datos para los filtros elegidos.') : graficaTiempo(columnasMes, 'mes')}
                        </div>
                    </div>
                    <div className="lg:col-span-7 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <h3 className="min-w-0 truncate text-xs sm:text-sm font-black text-slate-800">
                                Seguimiento {granSeg === 'dia' ? 'Diario' : 'Semanal'} {sufijo || 'FIRPLAK'}{mesSeg ? ` · ${nombreGran(mesSeg, 'mes')}` : ''}
                            </h3>
                            <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] shrink-0">
                                {([['dia', 'Diario'], ['semana', 'Semanal']] as const).map(([g, t]) => (
                                    <button key={g} onClick={() => { setGranSeg(g); if (sel && sel.gran !== 'mes') setSel(null); }}
                                        className={`px-1.5 py-0.5 rounded-md font-bold transition-all ${granSeg === g ? 'bg-[#324354] text-white shadow-xs' : 'text-slate-600 hover:text-black'}`}>{t}</button>
                                ))}
                            </div>
                        </div>
                        <div className="h-[var(--sp-h)] w-full">
                            {loading ? cargador : !columnasSeg.length ? vacio(granSeg === 'dia'
                                ? 'Sin ejecuciones exigidas por día para los filtros elegidos. El histórico es semanal: use Semanal.'
                                : 'Sin datos para los filtros elegidos.') : graficaTiempo(columnasSeg, granSeg)}
                        </div>
                    </div>
                </div>

                {/* Fila 2: por herramienta, por planta y por persona */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                    <div className="lg:col-span-3 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <h3 className="text-xs sm:text-sm font-black text-slate-800 mb-1.5 truncate">Cumplimiento por Herramienta</h3>
                        {/* Alto mínimo por barra para que los nombres no se monten; si no caben, se desplaza */}
                        <div className="h-[var(--sp-h)] w-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
                            {loading ? cargador : !porHerramienta.length ? vacio('Sin datos por herramienta.') : (
                                <div style={{ height: `max(100%, ${porHerramienta.length * 30 + 30}px)` }}>{barrasCategoria(porHerramienta, selHerr, setSelHerr, 112)}</div>
                            )}
                        </div>
                    </div>
                    <div className="lg:col-span-4 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <h3 className="text-xs sm:text-sm font-black text-slate-800 mb-1.5 truncate">Cumplimiento por Planta</h3>
                        <div className="h-[var(--sp-h)] w-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
                            {loading ? cargador : !porPlanta.length ? vacio('Sin datos por planta.') : (
                                <div style={{ height: `max(100%, ${porPlanta.length * 20 + 30}px)` }}>{barrasCategoria(porPlanta, selPlanta, setSelPlanta, 92)}</div>
                            )}
                        </div>
                    </div>
                    <div className="lg:col-span-5 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <div className="flex flex-nowrap items-center justify-between gap-2 mb-1.5">
                            <h3 className="min-w-0 truncate text-xs sm:text-sm font-black text-slate-800">Cumplimiento por Persona</h3>
                            <select value={rol} onChange={e => setRol(e.target.value as Rol | 'todos')}
                                className="shrink-0 h-6 rounded-md border border-slate-300 bg-white px-1.5 text-[10px] font-bold text-[#324354] outline-none focus:ring-2 focus:ring-[#324354]/20 cursor-pointer">
                                {([['todos', 'Todos'], ['Jefe', 'Jefes'], ['Supervisor', 'Supervisores'], ['Especialista', 'Especialistas'], ['Líder', 'Líderes']] as const).map(([r, t]) => (
                                    <option key={r} value={r}>{t}</option>
                                ))}
                            </select>
                        </div>
                        <div className="h-[var(--sp-h)] w-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
                            {loading ? cargador : !porPersona.length ? vacio('Sin datos por persona.') : (
                                <div style={{ height: Math.max(porPersona.length * 24 + 16, 180) }}>
                                    {barrasCategoria(porPersona, selPersona, setSelPersona, 170)}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Resumen por persona y por planta: quién cumple y quién no (meta del Sistema de Producción), con los mismos filtros */}
                {([['persona', 'Resumen por persona', resumenPersona], ['planta', 'Resumen por planta', resumenPlanta], ['herramienta', 'Resumen por herramienta', resumenHerramienta]] as const).map(([tipo, tit, filas]) => (
                    <div key={tipo} className="bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <h3 className="text-xs sm:text-sm font-black text-slate-800 mb-1.5">
                            {tit}
                            <span className="ml-2 text-[10px] font-bold">
                                <span className="text-emerald-700">{filas.filter(f => f.cumple).length} cumplen</span>
                                <span className="text-slate-400"> · </span>
                                <span className="text-rose-700">{filas.filter(f => !f.cumple).length} no cumplen</span>
                                <span className="text-slate-400"> (meta {META_SP} %)</span>
                            </span>
                        </h3>
                        <div className="max-h-[420px] overflow-auto">
                            <table className="w-full text-[11px]">
                                <thead className="sticky top-0 z-10 bg-[#324354] text-white text-[10px] uppercase">
                                    <tr>
                                        <th className="px-2 py-1.5 text-left font-black whitespace-nowrap">
                                            <FiltroColumnaExcel col="nombre" titulo={tipo === 'persona' ? 'Persona' : tipo === 'planta' ? 'Planta' : 'Herramienta'}
                                                valores={valoresTabla(tipo, 'nombre', filas)} seleccion={filtrosTabla[tipo]?.nombre || []} onSeleccion={v => setFiltroTabla(tipo, 'nombre', v)} orden={ordenTabla[tipo] || null} onOrden={o => setOrdenTabla(s => ({ ...s, [tipo]: o }))} /></th>
                                        {tipo === 'persona' && <th className="px-2 py-1.5 text-left font-black whitespace-nowrap">
                                            <FiltroColumnaExcel col="rolplanta" titulo="Rol · Planta"
                                                valores={valoresTabla(tipo, 'rolplanta', filas)} seleccion={filtrosTabla[tipo]?.rolplanta || []} onSeleccion={v => setFiltroTabla(tipo, 'rolplanta', v)} orden={ordenTabla[tipo] || null} onOrden={o => setOrdenTabla(s => ({ ...s, [tipo]: o }))} /></th>}
                                        {tipo !== 'persona' && <th className="px-2 py-1.5 text-left font-black whitespace-nowrap">Personas</th>}
                                        {tipo !== 'herramienta' && <th className="px-2 py-1.5 text-left font-black whitespace-nowrap">Herramientas (ejecutadas / exigidas)</th>}
                                        <th className="px-2 py-1.5 text-left font-black whitespace-nowrap">Fechas en que se ejecutó</th>
                                        {([['exigidas', 'Exigidas'], ['ejecutadas', 'Ejecutadas'], ['noejec', 'No ejec.'], ['cumplimiento', 'Cumplimiento'], ['estado', 'Estado']] as const).map(([c, h]) => (
                                            <th key={c} className="px-2 py-1.5 text-right font-black whitespace-nowrap">
                                                <FiltroColumnaExcel col={c} titulo={h} valores={valoresTabla(tipo, c, filas)} seleccion={filtrosTabla[tipo]?.[c] || []} onSeleccion={v => setFiltroTabla(tipo, c, v)} orden={ordenTabla[tipo] || null} onOrden={o => setOrdenTabla(s => ({ ...s, [tipo]: o }))} /></th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 align-top">
                                    {aplicarTabla(tipo, filas).map(f => (
                                        <tr key={f.nombre} className="hover:bg-[#F6F3EE]">
                                            <td className="px-2 py-1.5 font-semibold text-[#324354] whitespace-nowrap">{f.nombre}{f.soloExcel && <span className="ml-1 text-[9px] text-slate-400">(Excel)</span>}</td>
                                            {tipo === 'persona' && <td className="px-2 py-1.5 text-slate-500 whitespace-nowrap">{[f.rol, f.plantas].filter(Boolean).join(' · ') || '—'}</td>}
                                            {tipo !== 'persona' && (
                                                <td className="px-2 py-1.5 min-w-[180px]">
                                                    <span className="font-bold text-[#324354]">{f.personas.length}</span>
                                                    {f.personasNoCumplen.length > 0 && <span className="text-rose-700" title={f.personasNoCumplen.join(', ')}> · {f.personasNoCumplen.length} no cumplen: {f.personasNoCumplen.slice(0, 4).join(', ')}{f.personasNoCumplen.length > 4 ? `, +${f.personasNoCumplen.length - 4}` : ''}</span>}
                                                </td>
                                            )}
                                            {tipo !== 'herramienta' && (
                                                <td className="px-2 py-1.5 min-w-[220px]">
                                                    <div className="flex flex-wrap gap-1">
                                                        {f.herramientas.map(h => (
                                                            <span key={h.n} className={`px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${(h.pcts?.length ? promedio(h.pcts)! : h.exig ? ((h.puntos ?? h.ejec) / h.exig) * 100 : 0) >= META_SP ? 'bg-emerald-50 text-emerald-700' : h.ejec || h.pcts?.length ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                                                                {h.n} {h.pcts?.length ? `${promedio(h.pcts)!.toFixed(1)} %` : `${h.ejec + (h.extra || 0)}/${h.exig}`}
                                                            </span>
                                                        ))}
                                                        {!f.herramientas.length && <span className="text-slate-400">—</span>}
                                                    </div>
                                                </td>
                                            )}
                                            <td className="px-2 py-1.5 min-w-[200px] text-slate-600" title={f.fechas.map(x => x.split('-').reverse().join('/')).join(', ')}>
                                                {f.fechas.length ? <>{f.fechas.slice(0, 10).map(x => x.slice(8, 10) + '/' + x.slice(5, 7)).join(', ')}{f.fechas.length > 10 && <span className="text-slate-400"> +{f.fechas.length - 10} más</span>}</> : <span className="text-rose-600 font-bold">Ninguna</span>}
                                            </td>
                                            <td className="px-2 py-1.5 text-right">{f.exigidas || '—'}</td>
                                            <td className="px-2 py-1.5 text-right text-emerald-700 font-bold" title={f.adicionales ? `${f.realizadas} en su semana + ${f.adicionales} adicional(es) (no suben el cumplimiento por encima de 100 %)` : undefined}>{f.exigidas || f.adicionales ? f.realizadas + f.adicionales : '—'}</td>
                                            <td className="px-2 py-1.5 text-right text-rose-700 font-bold">{f.exigidas ? f.exigidas - f.ejecutadas : '—'}</td>
                                            <td className="px-2 py-1.5 text-right font-black whitespace-nowrap">{f.pct.toFixed(1)} %</td>
                                            <td className="px-2 py-1.5 text-right">
                                                <span className={`px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${f.cumple ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{f.cumple ? 'Cumple' : 'No cumple'}</span>
                                            </td>
                                        </tr>
                                    ))}
                                    {!filas.length && <tr><td colSpan={9} className="px-2 py-6 text-center text-slate-500">{loading ? 'Cargando…' : 'Sin datos para los filtros elegidos.'}</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}

                {/* Resumen semana × herramienta de la persona elegida (opción A: revisión de novedades una a una) */}
                {selPersona && desglosePersona.filas.length > 0 && (
                    <div className="bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                        <h3 className="text-xs sm:text-sm font-black text-slate-800 mb-1.5">
                            Resumen semanal de {selPersona}
                            <span className="ml-2 text-[10px] font-bold text-slate-500">exigidas, realizadas y qué quedó sin hacer, por semana y herramienta</span>
                        </h3>
                        <div className="overflow-x-auto">
                            <table className="w-full text-[11px] border-collapse">
                                <thead>
                                    <tr className="text-left text-slate-500 border-b border-slate-200">
                                        <th className="px-2 py-1 font-bold">Semana</th>
                                        <th className="px-2 py-1 font-bold">Herramienta</th>
                                        <th className="px-2 py-1 font-bold text-center">Exigidas</th>
                                        <th className="px-2 py-1 font-bold text-center">Realizadas</th>
                                        <th className="px-2 py-1 font-bold text-center">Recuperadas</th>
                                        <th className="px-2 py-1 font-bold text-center">De más</th>
                                        <th className="px-2 py-1 font-bold text-center">%</th>
                                        <th className="px-2 py-1 font-bold">Novedad</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(() => {
                                        const ddmm = (f: string) => f.split('-').reverse().slice(0, 2).join('/');
                                        const out: React.ReactNode[] = [];
                                        let lastSem = '';
                                        desglosePersona.filas.forEach(f => {
                                            if (f.clave !== lastSem) {
                                                lastSem = f.clave;
                                                const pSem = desglosePersona.porSemana.get(f.clave);
                                                out.push(
                                                    <tr key={`h-${f.clave}`} className="bg-slate-50 border-t border-slate-200">
                                                        <td colSpan={6} className="px-2 py-1 font-black text-slate-700">{f.semana} · {f.clave.slice(0, 4)}</td>
                                                        <td className="px-2 py-1 text-center font-black" style={{ color: colorColectivo(pSem) }}>{pct(pSem)}</td>
                                                        <td className="px-2 py-1 text-[10px] text-slate-500 font-bold">cumplimiento de la semana</td>
                                                    </tr>
                                                );
                                            }
                                            const novedad = f.porPlanta
                                                ? `Por planta: ${f.detalle}`
                                                : f.sinHacer.length
                                                    ? `Sin hacer: ${f.sinHacer.slice(0, 4).map(ddmm).join(', ')}${f.sinHacer.length > 4 ? ` +${f.sinHacer.length - 4}` : ''}`
                                                    : f.recuperadas ? `Recuperada: ${f.recuperadasF.slice(0, 4).map(ddmm).join(', ')}` : 'Al día';
                                            out.push(
                                                <tr key={`${f.clave}-${f.herrCod}`} className="border-t border-slate-100">
                                                    <td className="px-2 py-1 text-slate-400">{f.semana}</td>
                                                    <td className="px-2 py-1 font-semibold text-slate-700">{f.herr}{f.porPlanta ? ' (planta)' : ''}</td>
                                                    <td className="px-2 py-1 text-center">{f.porPlanta ? '—' : f.exigidas}</td>
                                                    <td className="px-2 py-1 text-center">{f.porPlanta ? '—' : f.hechas}</td>
                                                    <td className="px-2 py-1 text-center">{f.porPlanta ? '—' : (f.recuperadas || '—')}</td>
                                                    <td className="px-2 py-1 text-center">{f.porPlanta ? '—' : (f.demas || '—')}</td>
                                                    <td className="px-2 py-1 text-center font-black" style={{ color: colorColectivo(f.pct) }}>{pct(f.pct)}</td>
                                                    <td className={`px-2 py-1 ${!f.porPlanta && f.sinHacer.length ? 'text-rose-600 font-semibold' : !f.porPlanta && f.recuperadas ? 'text-amber-600' : 'text-slate-500'}`}>{novedad}</td>
                                                </tr>
                                            );
                                        });
                                        return out;
                                    })()}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-1">Cada herramienta pesa igual en la semana; el % de la semana es el promedio de sus herramientas. EE y TE no salen aquí porque se miden por planta, no por persona.</p>
                    </div>
                )}

                {/* Detalle de lo calificado: todo lo exigido con su resultado (lo elegido en las gráficas y los filtros) */}
                <div className="bg-white rounded-xl p-2.5 shadow-xs border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <h3 className="text-xs sm:text-sm font-black text-slate-800">
                            Detalle de lo calificado{chips.length ? ` · ${chips.map(c => c.texto).join(' · ')}` : ' · periodo de los filtros'}
                            <span className="ml-2 text-[10px] font-bold text-slate-500">
                                {detalle.filter(f => !f.hist && f.ok && !f.extra && f.te == null).length} de {detalle.filter(f => !f.hist && !f.extra && f.te == null).length} ejecutadas{detalle.some(f => f.extra) ? ` · ${detalle.filter(f => f.extra).length} adicional(es)` : ''}{detalle.some(f => f.hist) ? ` · ${detalle.filter(f => f.hist).length} semana(s) del histórico` : ''}
                            </span>
                        </h3>
                        <input value={buscaDetalle} onChange={e => setBuscaDetalle(e.target.value)} placeholder="Buscar persona, herramienta, planta…"
                            className="h-7 w-full sm:w-64 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-[#7B8E90]" />
                    </div>
                    <div className="max-h-[520px] overflow-y-auto overflow-x-auto">
                        <table className="w-full text-[11px]">
                            <thead className="sticky top-0 bg-[#324354] text-white text-[10px] uppercase">
                                <tr>{([['fecha', 'Fecha'], ['semana', 'Semana'], ['persona', 'Persona'], ['rol', 'Rol'], ['herr', 'Herramienta'], ['planta', 'Planta'], ['resultado', 'Resultado']] as const).map(([c, h]) => (
                                    <th key={c} className="px-2 py-1.5 text-left font-black whitespace-nowrap">
                                        <FiltroColumnaExcel col={c} titulo={h} valores={valoresTabla('detalle', c, detalleVisible)} seleccion={filtrosTabla.detalle?.[c] || []} onSeleccion={v => setFiltroTabla('detalle', c, v)} orden={ordenTabla.detalle || null} onOrden={o => setOrdenTabla(s => ({ ...s, detalle: o }))} /></th>
                                ))}</tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {detalleFiltrado.slice(0, 2000).map((f, i) => (
                                    <tr key={i} className="hover:bg-[#F6F3EE]">
                                        <td className="px-2 py-1 font-mono whitespace-nowrap">{f.fecha.split('-').reverse().join('/')}</td>
                                        <td className="px-2 py-1">{f.semana}</td>
                                        <td className="px-2 py-1 font-semibold text-[#324354] whitespace-nowrap">{f.persona}</td>
                                        <td className="px-2 py-1 text-slate-500">{f.rol}</td>
                                        <td className="px-2 py-1">{f.herr}</td>
                                        <td className="px-2 py-1 text-slate-500">{f.planta}</td>
                                        <td className="px-2 py-1">
                                            <span className={`px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${f.ok === true ? 'bg-emerald-50 text-emerald-700' : f.ok === false ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{f.resultado}</span>
                                        </td>
                                    </tr>
                                ))}
                                {!detalleFiltrado.length && <tr><td colSpan={7} className="px-2 py-6 text-center text-slate-500">{loading ? 'Cargando…' : 'Sin registros para los filtros elegidos.'}</td></tr>}
                            </tbody>
                        </table>
                        {detalleFiltrado.length > 2000 && <p className="text-[10px] text-slate-500 p-2">Se muestran 2.000 de {detalleFiltrado.length}: elija una semana o filtre para ver el resto.</p>}
                    </div>
                </div>
            </div>
        </section>
    );
}
