'use client';

// Copia de components/indicadores/SupervisoresDashboard.tsx de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, Lock, Pencil, Settings } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList, ReferenceLine } from 'recharts';
import { supabase } from '@/lib/manufactura/client';
import FiltroPbi from '@/components/manufactura/app/calidad/FiltroPbi';
import { ESCALA_BARRAS, escalaColor } from '@/lib/manufactura/app/escalaColor';
import { NOMBRE_PLANTA_VAR, type PlantaVar } from '@/lib/manufactura/app/variacion/reglas';
import { MESES, mesCorto, mesLargo } from '@/lib/manufactura/app/variacion/formato';
import { Evaluacion, INDICADORES, META_NOTA, colorNota, defIndicador, notaMetaAjuste, pct, plantasDe, promedio, type Config, type Indicador, type Persona } from '@/lib/manufactura/app/supervisores/calculo';
import { calcularApp, cargarConfig, conLimite, cargarFuentes, guardarValores, puedeVerSupervisores, type Fuentes } from '@/lib/manufactura/app/supervisores/datos';
import { VentanaCeldaSup, VentanaCerrar, VentanaConfigurar, aTexto, leerPct, type CeldaSup } from './SupervisoresVentanas';

// Tablero de Control → Indicadores Supervisores (15/12/2026). Reemplaza el Excel "RENDIMIENTO GLOBAL SUPERVISORES".
// Información reservada: solo la ven las personas de puede_ver_supervisores() (supervisores.sql).

const PRIMER_ANIO = 2026;
const COLOR_META = '#3b8f50';
const ALTO = 'h-[max(210px,calc(100dvh-470px))]';
const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const mesesDe = (anio: string, mesHoy: string) => Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`).filter(m => m <= mesHoy);
/** Letra con el color del semáforo (las casillas van sin fondo). */
const tinta = (v: number | null, meta: number) => (v == null ? undefined : v >= meta - 1e-9 ? '#2f7a43' : v >= meta - 0.1 ? '#8a6d00' : '#b03535');

const DetalleMes = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
        <div className="bg-white border border-slate-200 rounded-lg shadow-md p-2.5 text-[11px] min-w-[170px] space-y-0.5">
            <p className="font-black text-slate-800 first-letter:uppercase">{d.titulo}</p>
            <p className="flex justify-between gap-3"><span>Nota</span><b style={{ color: colorNota(d.valor, META_NOTA) }}>{pct(d.valor, 1)}</b></p>
            <p className="flex justify-between gap-3"><span>Meta</span><b>{pct(META_NOTA)}</b></p>
            {d.cubierto < 0.999 && <p className="text-amber-700">Con datos del {pct(d.cubierto)} del peso</p>}
        </div>
    );
};

export default function SupervisoresDashboard() {
    const hoy = hoyBogota(), mesHoy = hoy.slice(0, 7);
    const [correo, setCorreo] = useState<string | null>(null);
    const [autorizado, setAutorizado] = useState<boolean | null>(null);
    const [config, setConfig] = useState<Config | null>(null);
    const [fuentes, setFuentes] = useState<{ anio: string; datos: Fuentes | null } | null>(null);
    const [faltan, setFaltan] = useState<string[]>([]);
    const [avisos, setAvisos] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [anio, setAnio] = useState(hoy.slice(0, 4));
    const [mesesSel, setMesesSel] = useState<string[]>([]);
    const [elegida, setElegida] = useState<string | null>(null); // null = tablero general; si no, solo la información de esa persona
    const [anteriores, setAnteriores] = useState(false);
    const [celda, setCelda] = useState<CeldaSup | null>(null);
    const [ventana, setVentana] = useState<'cerrar' | 'configurar' | null>(null);

    const recargar = async () => setConfig(await cargarConfig());
    useEffect(() => {
        let vivo = true;
        (async () => {
            const { data } = await supabase.auth.getUser();
            if (!vivo) return;
            const c = data.user?.email ?? null, ok = puedeVerSupervisores(c);
            setCorreo(c);
            setAutorizado(ok);
            if (!ok) return;
            try { const x = await conLimite(cargarConfig()); if (vivo) setConfig(x); } catch (e) { if (vivo) setError((e as Error).message); }
        })();
        return () => { vivo = false; };
    }, []);

    // Los datos de la app se leen una vez por año (guardar o cerrar solo recarga lo registrado)
    const listo = config !== null;
    useEffect(() => {
        if (!config) return;
        let vivo = true;
        // El nivel de servicio se consulta fuera de la app: solo los meses donde hace falta
        const previa = new Evaluacion(config, new Map());
        const mesesNS = mesesDe(anio, mesHoy).filter(m => config.personas.some(p => { const c = previa.celda(p, m, 'ns'); return c.peso > 0 && c.valor == null; }));
        cargarFuentes(hoy, Number(anio), mesesNS, f => { if (vivo) setFaltan(f); })
            .then(r => { if (vivo) { setFuentes({ anio, datos: r.fuentes }); setAvisos(r.avisos); } })
            .catch(e => { if (vivo) { setFuentes({ anio, datos: null }); setAvisos([(e as Error).message]); } });
        return () => { vivo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listo, anio]);

    const meses = useMemo(() => mesesDe(anio, mesHoy), [anio, mesHoy]);
    const cargandoApp = fuentes?.anio !== anio;
    const ev = useMemo(() => (config ? new Evaluacion(config, fuentes?.anio === anio && fuentes.datos ? calcularApp(config, fuentes.datos, meses) : new Map()) : null), [config, fuentes, anio, meses]);
    // Sin mes elegido, los promedios son de los meses cerrados: el que está en curso los cambiaría
    const periodo = useMemo(() => {
        const s = meses.filter(m => (mesesSel.length ? mesesSel.includes(m.slice(5, 7)) : m < mesHoy));
        return s.length ? s : meses;
    }, [meses, mesesSel, mesHoy]);

    if (autorizado === false) return (
        <div className="bg-white rounded-2xl p-10 border border-[#e2ded5] flex flex-col items-center gap-2 text-center text-sm text-slate-600"><Lock className="w-6 h-6 text-[#324354]" /> Esta pestaña es reservada. Su usuario no tiene acceso.</div>
    );
    if (error) return <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>;
    if (!ev || !config) return <div className="bg-white rounded-2xl p-10 border border-[#e2ded5] flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Cargando indicadores…</div>;
    if (!config.personas.length) return <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Todavía no hay supervisores cargados. Falta ejecutar 1_supervisores_historico.sql en Supabase.</p>;

    const personas = config.personas.filter(p => (p.activo || anteriores) && meses.some(m => ev.evaluada(p, m)));
    const hayAnteriores = config.personas.some(p => !p.activo && meses.some(m => ev.evaluada(p, m)));
    const persona = personas.find(p => p.id === elegida) ?? null;
    const aniosDisponibles = Array.from({ length: Number(mesHoy.slice(0, 4)) - PRIMER_ANIO + 1 }, (_, i) => String(PRIMER_ANIO + i)).reverse();
    const planta = (p: Persona) => {
        const x = plantasDe(config.asignaciones, p.id, periodo[periodo.length - 1]) ?? plantasDe(config.asignaciones, p.id, [...meses].reverse().find(m => ev.evaluada(p, m)) || '');
        return !x ? '' : x.length > 1 ? 'Todas las plantas' : x[0] === 'FV' ? 'Fibra de Vidrio y RTM' : NOMBRE_PLANTA_VAR[x[0] as PlantaVar] ?? x[0];
    };
    const elegirMes = (m?: string) => { if (m) setMesesSel(s => (s.length === 1 && s[0] === m.slice(5, 7) ? [] : [m.slice(5, 7)])); };
    const cerrados = meses.filter(m => m < mesHoy);

    // General: el promedio por mes es el de los supervisores de planta (quien responde por todas las plantas tiene otros pesos)
    const dePlanta = personas.filter(p => p.esquema === 'supervisor');
    const serie = meses.filter(m => !persona || ev.evaluada(persona, m)).map(m => {
        const n = persona ? ev.nota(persona, m) : { nota: promedio(dePlanta.map(p => ev.nota(p, m).nota)), cubierto: 1 };
        return { mes: m, label: mesCorto(m, false) + (m === mesHoy ? '*' : ''), titulo: mesLargo(m) + (m === mesHoy ? ' (en curso)' : ''), valor: n.nota, cubierto: n.cubierto };
    });
    const perdidas = persona ? INDICADORES.map(i => ({ id: i.id, nombre: i.nombre, puntos: ev.puntosPerdidos(persona, periodo, i.id) ?? 0, cumpl: ev.indicadorPeriodo(persona, periodo, i.id) }))
        .filter(x => x.puntos > 0.0005).sort((a, b) => b.puntos - a.puntos) : [];
    const mayor = perdidas[0]?.puntos || 1;
    const recordatorio = persona && notaMetaAjuste(plantasDe(config.asignaciones, persona.id, periodo[periodo.length - 1]));
    const suyos = persona ? INDICADORES.filter(i => periodo.some(m => ev.celda(persona, m, i.id).peso > 0)) : [];
    const columnas = INDICADORES.filter(i => personas.some(p => ev.indicadorPeriodo(p, periodo, i.id) != null));
    const orden = personas.map(p => ({ p, prom: ev.periodo(p, periodo) })).sort((x, y) => (y.prom ?? -1) - (x.prom ?? -1));
    const fondoPromedio = escalaColor(orden.map(x => x.prom)), barraPromedio = escalaColor(orden.map(x => x.prom), ESCALA_BARRAS);

    return (
        <section className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#e2ded5] space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-2 border-b border-slate-100 text-xs">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        {persona && <button onClick={() => setElegida(null)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold bg-slate-100 hover:bg-slate-200 text-[#324354] cursor-pointer"><ArrowLeft className="w-3.5 h-3.5" /> General</button>}
                        <h2 className="text-base sm:text-lg font-black text-[#324354]">{persona ? persona.nombre : 'Indicadores Supervisores'}</h2>
                        {!persona && <button onClick={() => setVentana('cerrar')} disabled={cargandoApp} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold bg-[#324354] hover:bg-[#25323f] text-white cursor-pointer disabled:opacity-50"><Lock className="w-3.5 h-3.5" /> Cerrar mes</button>}
                        {!persona && <button onClick={() => setVentana('configurar')} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"><Settings className="w-3.5 h-3.5" /> Configurar</button>}
                        {!persona && hayAnteriores && <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer"><input type="checkbox" checked={anteriores} onChange={e => setAnteriores(e.target.checked)} /> Ver supervisores anteriores</label>}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 first-letter:uppercase">{periodo.length === 1 ? mesLargo(periodo[0]) : `promedio de ${periodo.length} meses`}, meta {pct(META_NOTA)}{persona && `. ${planta(persona)}`}</p>
                </div>
                <div className="flex items-start gap-2">
                    <FiltroPbi titulo="Supervisor" seleccion={persona ? [persona.id] : []} opciones={personas.map(p => ({ value: p.id, label: p.nombre }))} onChange={v => setElegida(v.filter(x => x !== persona?.id).pop() ?? null)} onBorrar={() => setElegida(null)} puedeBorrar={!!persona} />
                    <FiltroPbi titulo="Año" seleccion={[anio]} opciones={aniosDisponibles.map(a => ({ value: a, label: a }))} onChange={a => { const n = a.filter(x => x !== anio).pop(); if (n) { setAnio(n); setMesesSel([]); } }} onBorrar={() => {}} puedeBorrar={false} />
                    <FiltroPbi titulo="Mes" seleccion={mesesSel} opciones={meses.map(m => ({ value: m.slice(5, 7), label: MESES[Number(m.slice(5, 7)) - 1] }))} onChange={setMesesSel} onBorrar={() => setMesesSel([])} puedeBorrar={mesesSel.length > 0} />
                </div>
            </div>

            {!cargandoApp && avisos.length > 0 && <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">No se pudo leer todo lo de la app; las notas pueden estar incompletas. {avisos.join('. ')}</p>}

            {/* Mientras faltan los datos de la app no se muestran notas: con solo lo del Excel saldrían incompletas */}
            {cargandoApp ? (
                <div role="status" className="min-h-[320px] flex flex-col items-center justify-center gap-2 text-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#324354]" />
                    <p className="text-sm font-bold text-[#324354]">Calculando los indicadores…</p>
                    <p className="text-[11px] text-slate-500">Las notas aparecen cuando estén todos los datos.{faltan.length > 0 && ` Falta: ${faltan.join(', ')}.`}</p>
                </div>
            ) : persona ? <>
                {/* Solo la persona elegida */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 lg:[grid-template-columns:1.5fr_repeat(var(--n),minmax(0,1fr))]" style={{ '--n': suyos.length } as React.CSSProperties}>
                    <div className="px-2.5 py-1.5 rounded-xl border border-[#324354] bg-[#324354] text-white min-w-0">
                        <p className="text-[9px] font-bold uppercase text-white/75 truncate">Nota</p>
                        <p className="flex items-baseline justify-between gap-1"><span className="text-xl font-black leading-tight whitespace-nowrap">{pct(ev.periodo(persona, periodo), 1)}</span><span className="text-[9px] font-bold text-white/75 whitespace-nowrap">meta {pct(META_NOTA)}</span></p>
                    </div>
                    {suyos.map(i => {
                        const v = ev.indicadorPeriodo(persona, periodo, i.id);
                        return (
                            <div key={i.id} title={i.ayuda} className="px-2 py-1.5 rounded-xl border border-slate-200 bg-slate-50 min-w-0">
                                <p className="text-[9px] font-bold uppercase text-slate-500 truncate">{i.corto}</p>
                                <p className="flex items-baseline justify-between gap-1"><span className="text-sm font-black whitespace-nowrap" style={{ color: tinta(v, i.meta) }}>{pct(v, 1)}</span><span className="text-[8px] font-bold text-slate-500 whitespace-nowrap">meta {pct(i.meta)}</span></p>
                            </div>
                        );
                    })}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                    <NotaPorMes titulo="Nota por mes" serie={serie} elegido={m => !mesesSel.length || periodo.includes(m)} onMes={elegirMes} className="lg:col-span-7" />
                    <div className="lg:col-span-5 bg-white rounded-xl p-2.5 border border-slate-200 min-w-0">
                        <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate" title="Puntos de la nota que se pierden en promedio: peso × lo que faltó para el 100 %">Qué le baja la nota <span className="text-[10px] font-medium text-slate-500">(puntos)</span></h3>
                        <div className={`${ALTO} flex flex-col pt-1`}>
                            {!perdidas.length && <p className="text-[11px] text-slate-500 pt-6 text-center">Sin puntos perdidos en el periodo.</p>}
                            {perdidas.map(x => (
                                <div key={x.id} title={defIndicador(x.id).ayuda} className="flex-1 min-h-0 max-h-[42px] flex flex-col justify-center">
                                    <p className="flex justify-between gap-2 text-[11px] leading-tight"><span className="truncate text-slate-700">{x.nombre} <span className="text-slate-500">al {pct(x.cumpl)}</span></span><b className="tabular-nums text-[#324354]">−{(x.puntos * 100).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b></p>
                                    <div className="h-1.5 rounded bg-slate-100 mt-0.5"><div className="h-1.5 rounded bg-[#7B8E90]" style={{ width: `${(x.puntos / mayor) * 100}%` }} /></div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
                <Tabla key={persona.id + anio} ev={ev} persona={persona} meses={meses} periodo={periodo} mesHoy={mesHoy} correo={correo} onCelda={setCelda} onGuardado={recargar} />
                {recordatorio && <p className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-slate-700"><b>Nota:</b> {recordatorio}</p>}
            </> : <>
                {/* Tablero general */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                    <div className="lg:col-span-7 bg-white rounded-xl p-2.5 border border-slate-200 min-w-0">
                        <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate">Comparación de supervisores <span className="text-[10px] font-medium text-slate-500">(toque uno para ver su información)</span></h3>
                        <div className={`${ALTO} flex flex-col pt-1`}>
                            {orden.map(({ p, prom }) => (
                                <button key={p.id} onClick={() => setElegida(p.id)} title={`Ver a ${p.nombre}`} className="flex-1 min-h-0 w-full flex items-center gap-2 text-left cursor-pointer group">
                                    <span className="w-[124px] sm:w-[225px] shrink-0 truncate text-[11px] text-slate-700 group-hover:underline"><b className="text-[#324354]">{p.nombre}</b> <span className="hidden sm:inline text-[10px] text-slate-500">{planta(p)}</span></span>
                                    <span className="relative flex-1 self-stretch flex items-center">
                                        <span className="w-full h-[55%] max-h-[18px] rounded bg-slate-100 overflow-hidden">
                                            <span className="block h-full rounded" style={{ width: `${Math.min(100, (prom ?? 0) * 100)}%`, backgroundColor: barraPromedio(prom) ?? colorNota(prom, META_NOTA) }} />
                                        </span>
                                        <span className="absolute inset-y-0 border-l-[1.5px] border-dashed" style={{ left: `${META_NOTA * 100}%`, borderColor: COLOR_META }} />
                                    </span>
                                    <span className="w-[50px] shrink-0 text-right text-[12px] font-black tabular-nums whitespace-nowrap text-black">{prom == null ? <span className="text-[9px] font-medium text-slate-500">sin nota</span> : pct(prom, 1)}</span>
                                </button>
                            ))}
                            <p className="shrink-0 h-4 text-[9px] font-bold flex gap-2" style={{ color: COLOR_META }}><span className="w-[124px] sm:w-[225px] shrink-0" /><span className="relative flex-1"><span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${META_NOTA * 100}%` }}>Meta {pct(META_NOTA)}</span></span><span className="w-[50px] shrink-0" /></p>
                        </div>
                    </div>
                    <NotaPorMes titulo="Promedio de los supervisores de planta" serie={serie} elegido={m => !mesesSel.length || periodo.includes(m)} onMes={elegirMes} className="lg:col-span-5" />
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <h3 className="text-xs sm:text-sm font-black text-[#324354] mb-1">Cumplimiento por indicador</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-[11px] border-collapse">
                            <thead><tr className="text-[9.5px] uppercase text-slate-500 border-b border-slate-200">
                                <th className="sticky left-0 bg-white text-left font-black py-1 pr-2 min-w-[140px]">Supervisor</th>
                                {columnas.map(i => <th key={i.id} title={i.ayuda} className="font-black px-1.5 whitespace-nowrap">{i.corto}</th>)}
                                <th className="font-black px-1.5" title="Promedio ponderado de los indicadores en el periodo">Promedio</th>
                            </tr></thead>
                            <tbody>
                                {orden.map(({ p, prom }) => (
                                    <tr key={p.id} onClick={() => setElegida(p.id)} className="border-b border-slate-100 cursor-pointer hover:bg-slate-50">
                                        <td className="sticky left-0 bg-white py-1.5 pr-2 whitespace-nowrap font-bold text-slate-700">{p.nombre}</td>
                                        {columnas.map(i => { const v = ev.indicadorPeriodo(p, periodo, i.id); return <td key={i.id} className={`text-center tabular-nums whitespace-nowrap font-bold ${v == null ? 'text-slate-300' : 'text-black'}`}>{pct(v, 1)}</td>; })}
                                        <td className="text-center tabular-nums whitespace-nowrap font-black text-black" style={{ backgroundColor: fondoPromedio(prom) }}>{pct(prom, 1)}</td>
                                    </tr>
                                ))}
                                <tr className="text-slate-500"><td className="sticky left-0 bg-white py-1 pr-2 font-bold">Meta</td>{columnas.map(i => <td key={i.id} className="text-center tabular-nums whitespace-nowrap">{pct(i.meta)}</td>)}<td className="text-center tabular-nums whitespace-nowrap">{pct(META_NOTA)}</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </>}

            {celda && <VentanaCeldaSup celda={celda} ev={ev} correo={correo} onClose={() => setCelda(null)} onGuardado={async () => { await recargar(); setCelda(null); }} />}
            {ventana === 'cerrar' && <VentanaCerrar meses={(cerrados.length ? cerrados : meses).slice().reverse()} ev={ev} correo={correo} onClose={() => setVentana(null)} onGuardado={async () => { await recargar(); setVentana(null); }} />}
            {ventana === 'configurar' && <VentanaConfigurar ev={ev} mesHoy={mesHoy} correo={correo} onClose={() => setVentana(null)} onGuardado={recargar} />}
        </section>
    );
}

interface PuntoMes { mes: string; label: string; titulo: string; valor: number | null; cubierto: number }
function NotaPorMes({ titulo, serie, elegido, onMes, className }: { titulo: string; serie: PuntoMes[]; elegido: (m: string) => boolean; onMes: (m?: string) => void; className: string }) {
    // El mes en curso se pinta con la escala, pero no la corre
    const cerrados = serie.filter(x => !x.label.endsWith('*')), color = escalaColor((cerrados.length ? cerrados : serie).map(x => x.valor), ESCALA_BARRAS);
    return (
        <div className={`${className} bg-white rounded-xl p-2.5 border border-slate-200 min-w-0`}>
            <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate">{titulo}</h3>
            <div className={ALTO}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={serie} margin={{ top: 18, right: 8, left: 0, bottom: 0 }} onClick={(e: any) => onMes(serie[Number(e?.activeIndex ?? NaN)]?.mes)} style={{ cursor: 'pointer' }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
                        <YAxis tick={{ fontSize: 10 }} width={46} domain={[0, 1]} tickFormatter={n => pct(n)} />
                        <Tooltip content={<DetalleMes />} />
                        <ReferenceLine y={META_NOTA} stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} />
                        <Bar dataKey="valor" isAnimationActive={false} maxBarSize={56}>
                            {serie.map(x => <Cell key={x.mes} fill={color(x.valor) ?? colorNota(x.valor, META_NOTA)} fillOpacity={elegido(x.mes) ? 1 : 0.3} />)}
                            <LabelList dataKey="valor" position="top" formatter={(n: any) => (n == null ? '' : (n * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 }))} style={{ fontSize: 10, fontWeight: 800, fill: '#334155', stroke: '#fff', strokeWidth: 3, paintOrder: 'stroke' }} />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

// Mes × indicador del supervisor elegido. Clic en un valor: de dónde sale. "Editar valores": todas las casillas editables.
function Tabla({ ev, persona, meses, periodo, mesHoy, correo, onCelda, onGuardado }: { ev: Evaluacion; persona: Persona; meses: string[]; periodo: string[]; mesHoy: string; correo: string | null; onCelda: (c: CeldaSup) => void; onGuardado: () => Promise<void> }) {
    const [editando, setEditando] = useState(false);
    const [cambios, setCambios] = useState<Map<string, string>>(new Map()); // mes|indicador → lo escrito
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const suyos = meses.filter(m => ev.evaluada(persona, m));
    const filas = INDICADORES.filter(i => suyos.some(m => ev.celda(persona, m, i.id).peso > 0));
    const escribir = (k: string, t: string, original: string) => setCambios(m => { const n = new Map(m); if (t === original) n.delete(k); else n.set(k, t); return n; });
    const salir = () => { setEditando(false); setCambios(new Map()); setError(null); };
    const guardar = async () => {
        const lista = [...cambios].map(([k, t]) => {
            const [mes, indicador] = k.split('|') as [string, Indicador];
            return { persona: persona.id, mes, indicador, valor_manual: leerPct(t), nota: ev.celda(persona, mes, indicador).fila?.nota ?? null };
        });
        if (lista.some(c => c.valor_manual != null && !(c.valor_manual >= 0 && c.valor_manual <= 2))) { setError('Cada valor debe ser un porcentaje entre 0 y 200.'); return; }
        setGuardando(true);
        setError(null);
        try { await guardarValores(lista, correo); await onGuardado(); salir(); } catch (e) { setError((e as Error).message); }
        setGuardando(false);
    };
    const promedioNota = ev.periodo(persona, periodo);
    return (
        <div className={`bg-white rounded-xl p-2.5 border ${editando ? 'border-amber-500 ring-4 ring-amber-100' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h3 className="text-xs sm:text-sm font-black text-[#324354]">Detalle de {persona.nombre} <span className="text-[10px] font-medium text-slate-500 ml-1">{editando ? 'Escriba el cumplimiento en %. Una casilla vacía vuelve al valor automático.' : 'Toque un valor para ver de dónde sale.'}</span></h3>
                {!editando ? <button onClick={() => setEditando(true)} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#324354] hover:bg-[#25323f] text-white cursor-pointer"><Pencil className="w-3.5 h-3.5" /> Editar valores</button> : (
                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-[10px] font-black uppercase text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">Modo edición</span>
                        <button onClick={salir} disabled={guardando} className="px-2.5 py-1 rounded-lg font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50">Cancelar</button>
                        <button onClick={guardar} disabled={guardando || !cambios.size} className="px-2.5 py-1 rounded-lg font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer disabled:opacity-50 disabled:cursor-default">{guardando ? 'Guardando…' : `Guardar${cambios.size ? ` (${cambios.size})` : ''}`}</button>
                    </div>
                )}
            </div>
            {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-1">{error}</p>}
            <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-separate border-spacing-[2px]">
                    <thead><tr className="text-[9.5px] uppercase text-slate-500">
                        <th className="sticky left-0 z-10 bg-white text-left font-black pr-2 min-w-[150px]">Indicador</th>
                        <th className="font-black px-1.5" title="Peso vigente en el último mes">Peso</th><th className="font-black px-1.5">Meta</th>
                        {suyos.map(m => <th key={m} className="font-black px-1.5">{mesCorto(m, false)}{m === mesHoy && '*'}</th>)}
                        <th className="font-black px-1.5">Prom.</th>
                    </tr></thead>
                    <tbody>
                        {filas.map(i => {
                            const prom = ev.indicadorPeriodo(persona, periodo, i.id), pesoHoy = ev.celda(persona, suyos[suyos.length - 1], i.id).peso;
                            return (
                                <tr key={i.id}>
                                    <td className="sticky left-0 z-10 bg-white whitespace-nowrap pr-2 text-slate-700 font-bold" title={i.ayuda}>{i.nombre}</td>
                                    <td className="text-center tabular-nums text-slate-500 whitespace-nowrap">{pesoHoy ? pct(pesoHoy) : '—'}</td><td className="text-center tabular-nums text-slate-500 whitespace-nowrap">{pct(i.meta)}</td>
                                    {suyos.map(m => {
                                        const c = ev.celda(persona, m, i.id);
                                        if (!c.peso) return <td key={m} className="text-center text-slate-300" title="Este mes no se midió">·</td>;
                                        if (editando) {
                                            const k = `${m}|${i.id}`, original = aTexto(c.valor), escrito = cambios.get(k);
                                            return (
                                                <td key={m} className="text-center">
                                                    <input type="number" step="any" min={0} value={escrito ?? original} disabled={guardando} aria-label={`${i.nombre} ${mesLargo(m)}`} onChange={e => escribir(k, e.target.value, original)}
                                                        className={`w-[58px] text-right tabular-nums rounded border px-1 py-0.5 outline-none focus:ring-2 focus:ring-amber-200 ${escrito != null ? 'border-amber-500 bg-amber-50 font-bold' : 'border-slate-300'}`} />
                                                </td>
                                            );
                                        }
                                        return (
                                            <td key={m} onClick={() => onCelda({ persona, mes: m, indicador: i.id })} title={[`Peso ${pct(c.peso)}`, c.detalle, c.fila?.nota !== c.detalle && c.fila?.nota].filter(Boolean).join('. ')}
                                                className={`text-center tabular-nums whitespace-nowrap rounded px-1 py-1 font-bold cursor-pointer hover:ring-2 hover:ring-[#324354]/40 ${c.valor == null ? 'border border-dashed border-slate-300 text-slate-400' : ''}`} style={{ color: tinta(c.valor, i.meta) }}>
                                                {c.origen === 'manual' ? <span className="text-amber-600">• </span> : c.fila?.nota ? <span className="text-sky-600">• </span> : null}{c.valor == null ? '—' : pct(c.valor, i.meta === 1 ? 0 : 1)}
                                            </td>
                                        );
                                    })}
                                    <td className="text-center tabular-nums whitespace-nowrap font-bold px-1 rounded" style={{ color: tinta(prom, i.meta) }}>{pct(prom, 1)}</td>
                                </tr>
                            );
                        })}
                        <tr className="font-black">
                            <td className="sticky left-0 z-10 bg-[#324354] text-white px-2 py-1 rounded">Nota del mes</td><td className="text-center bg-[#324354] text-white rounded whitespace-nowrap">100 %</td><td className="text-center bg-[#324354] text-white rounded whitespace-nowrap">{pct(META_NOTA)}</td>
                            {suyos.map(m => {
                                const { nota, cubierto } = ev.nota(persona, m), excel = ev.totalExcel(persona, m), difiere = excel != null && nota != null && Math.abs(excel - nota) >= 0.0005;
                                return (
                                    <td key={m} title={[ev.notaConservada(persona, m) ? 'Calificación conservada del Excel' : '', cubierto < 0.999 && nota != null ? `Con datos del ${pct(cubierto)} del peso` : '', difiere ? `El Excel decía ${pct(excel, 1)}` : ''].filter(Boolean).join('. ') || undefined}
                                        className="text-center tabular-nums whitespace-nowrap rounded px-1" style={{ color: tinta(nota, META_NOTA) }}>{pct(nota, 1)}{difiere && <sup className="text-slate-500">e</sup>}</td>
                                );
                            })}
                            <td className="text-center tabular-nums whitespace-nowrap rounded" style={{ color: tinta(promedioNota, META_NOTA) }}>{pct(promedioNota, 1)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p className="text-[9.5px] text-slate-500 mt-1"><span className="text-amber-600">•</span> escrito a mano <span className="text-sky-600 ml-2">•</span> con nota <span className="ml-2"><sup>e</sup> la nota del Excel era distinta (pase el mouse para verla)</span>{suyos.includes(mesHoy) && <span className="ml-2">* mes en curso: no entra en los promedios</span>}</p>
        </div>
    );
}
