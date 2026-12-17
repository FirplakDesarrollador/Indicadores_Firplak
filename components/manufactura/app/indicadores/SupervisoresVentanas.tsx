'use client';

// Copia de components/indicadores/SupervisoresVentanas.tsx de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { NOMBRE_PLANTA_VAR, PLANTAS_VAR, type PlantaVar } from '@/lib/manufactura/app/variacion/reglas';
import { mesLargo } from '@/lib/manufactura/app/variacion/formato';
import { INDICADORES, defIndicador, notaMetaAjuste, pct, plantasDe, responsableHH, type Evaluacion, type Indicador, type Persona } from '@/lib/manufactura/app/supervisores/calculo';
import { cargarEmpleados, cerrarMes, guardarPesos, guardarPlanta, guardarResponsable, guardarValores } from '@/lib/manufactura/app/supervisores/datos';

export interface CeldaSup { persona: Persona; mes: string; indicador: Indicador }
const BTN = 'px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';
const CAMPO = 'mt-1 w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm bg-white';
/** "85" → 0,85. Vacío = null; texto inválido = NaN. */
export const leerPct = (t: string): number | null => (t.trim() === '' ? null : Math.round(Number(t.replace(',', '.')) * 1e4) / 1e6);
export const aTexto = (v: number | null | undefined) => (v == null ? '' : String(Math.round(v * 1000) / 10));

function Ventana({ titulo, chip, fija, ancho = 'max-w-md', onClose, children, pie }: { titulo: string; chip: string; fija: boolean; ancho?: string; onClose: () => void; children: React.ReactNode; pie?: React.ReactNode }) {
    useEffect(() => {
        const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !fija) onClose(); };
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, [fija, onClose]);
    return (
        <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-2 sm:p-5 overflow-y-auto" onMouseDown={e => { if (e.target === e.currentTarget && !fija) onClose(); }}>
            <div className={`bg-white rounded-2xl border-2 border-[#324354] shadow-2xl w-full ${ancho} overflow-hidden`}>
                <div className="flex items-start justify-between gap-2 p-4 pb-2">
                    <div>
                        <span className="text-[10px] font-black uppercase text-[#324354] bg-[#324354]/10 px-2 py-0.5 rounded-md">{chip}</span>
                        <h3 className="text-lg font-black text-[#324354] mt-1">{titulo}</h3>
                    </div>
                    <button onClick={onClose} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
                </div>
                <div className="px-4 pb-4 space-y-3 text-xs text-slate-700">{children}</div>
                {pie && <div className="bg-[#F6F3EE] border-t border-[#e2ded5] px-4 py-3 flex justify-end gap-2">{pie}</div>}
            </div>
        </div>
    );
}

// De dónde sale el cumplimiento, el escrito a mano y su nota
export function VentanaCeldaSup({ celda, ev, correo, onClose, onGuardado }: { celda: CeldaSup; ev: Evaluacion; correo: string | null; onClose: () => void; onGuardado: () => Promise<void> }) {
    const { persona, mes, indicador } = celda, def = defIndicador(indicador);
    const c = ev.celda(persona, mes, indicador), f = c.fila;
    const recordatorio = indicador === 'ajuste' ? notaMetaAjuste(plantasDe(ev.config.asignaciones, persona.id, mes)) : null;
    const valor0 = aTexto(f?.valor_manual), nota0 = f?.nota || '';
    const [valor, setValor] = useState(valor0);
    const [nota, setNota] = useState(nota0);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const manual = leerPct(valor), cambio = valor !== valor0 || nota !== nota0;
    const auto = f?.valor_excel ?? f?.valor_cierre ?? c.app?.valor ?? null;
    const final = manual ?? auto;
    const guardar = async () => {
        if (manual != null && !(manual >= 0 && manual <= 2)) { setError('Escriba un porcentaje entre 0 y 200.'); return; }
        setGuardando(true);
        setError(null);
        try { await guardarValores([{ persona: persona.id, mes, indicador, valor_manual: manual, nota: nota.trim() || null }], correo); await onGuardado(); }
        catch (e) { setError((e as Error).message); setGuardando(false); }
    };
    const renglon = (id: string, t: string, x: number | null | undefined, detalle?: string | null) => x != null && (
        <div className={`px-2.5 py-1.5 rounded-lg border ${c.origen === id ? 'bg-slate-50 border-[#324354]/40' : 'border-slate-200'}`}>
            <p className={`flex justify-between gap-3 ${c.origen === id ? 'font-black text-[#324354]' : ''}`}><span>{t}{c.origen === id && ' (en uso)'}</span><span className="tabular-nums">{pct(x, 1)}</span></p>
            {detalle && <p className="text-[10.5px] text-slate-500 mt-0.5">{detalle}</p>}
        </div>
    );
    return (
        <Ventana chip={persona.nombre} titulo={`${def.nombre}, ${mesLargo(mes)}`} fija={guardando || cambio} onClose={onClose}
            pie={<>
                <button onClick={onClose} disabled={guardando} className={`${BTN} bg-white border border-slate-300`}>Cancelar</button>
                <button onClick={guardar} disabled={guardando || !cambio} className={`${BTN} bg-[#324354] text-white`}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </>}>
            <p className="text-slate-500">{def.ayuda}</p>
            <div className="space-y-1">
                {renglon('excel', 'Excel de supervisores', f?.valor_excel)}
                {renglon('cierre', 'Guardado al cerrar el mes', f?.valor_cierre, f?.detalle_cierre)}
                {renglon('app', 'Calculado por la app', c.app?.valor, c.app?.detalle)}
                {f?.valor_excel == null && f?.valor_cierre == null && c.app?.valor == null && <p className="px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-500">La app no tiene este dato. Mientras falte, su peso se reparte entre los demás indicadores.</p>}
            </div>
            {recordatorio && <p className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200"><b>Nota:</b> {recordatorio}</p>}
            {c.app?.registros && <p className="px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200"><b>Quién registró Hora-Hora de la planta ese mes:</b> {c.app.registros}</p>}
            <label className="block">
                <span className="font-bold text-[#324354]">Cumplimiento escrito a mano, en % {auto != null && <span className="font-medium text-slate-500">(vacío: se usa el automático)</span>}</span>
                <input type="number" step="any" min={0} value={valor} placeholder={aTexto(auto)} onChange={e => setValor(e.target.value)} className={CAMPO} />
            </label>
            <label className="block">
                <span className="font-bold text-[#324354]">Nota (opcional)</span>
                <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} maxLength={500} className={CAMPO} />
            </label>
            <p className="flex justify-between px-2.5 py-2 rounded-lg bg-[#324354] text-white font-black text-sm"><span>Suma a la nota</span><span>{final == null ? '—' : `${pct(final, 1)} × ${pct(c.peso)} = ${(final * c.peso * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} puntos`}</span></p>
            {f?.actualizado_por && <p className="text-[10px] text-slate-500">Último cambio: {f.actualizado_por}</p>}
            {error && <p className="font-bold text-rose-700">{error}</p>}
        </Ventana>
    );
}

// Guarda lo calculado por la app en los indicadores que no vienen del Excel
export function VentanaCerrar({ meses, ev, correo, onClose, onGuardado }: { meses: string[]; ev: Evaluacion; correo: string | null; onClose: () => void; onGuardado: () => Promise<void> }) {
    const [mes, setMes] = useState(meses[0] || '');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { filas, faltan, recierre } = useMemo(() => {
        const filas: Parameters<typeof cerrarMes>[0] = [], faltan: string[] = [];
        let recierre = 0;
        for (const p of ev.config.personas) for (const { id, corto } of INDICADORES) {
            const c = ev.celda(p, mes, id);
            if (!c.peso || c.fila?.valor_excel != null) continue;
            if (c.app?.valor != null) { filas.push({ persona: p.id, mes, indicador: id, valor_cierre: c.app.valor, detalle_cierre: c.app.detalle }); if (c.fila?.valor_cierre != null) recierre++; }
            else if (c.valor == null) faltan.push(`${p.nombre} (${corto})`);
        }
        return { filas, faltan, recierre };
    }, [ev, mes]);
    const guardar = async () => {
        setGuardando(true);
        setError(null);
        try { await cerrarMes(filas, correo); await onGuardado(); }
        catch (e) { setError((e as Error).message); setGuardando(false); }
    };
    return (
        <Ventana chip="Cierre" titulo="Cerrar mes" fija={guardando} onClose={onClose}
            pie={<>
                <button onClick={onClose} disabled={guardando} className={`${BTN} bg-white border border-slate-300`}>Cancelar</button>
                <button onClick={guardar} disabled={guardando || !filas.length} className={`${BTN} bg-[#324354] text-white`}>{guardando ? 'Guardando…' : recierre ? 'Cerrar de nuevo' : 'Cerrar mes'}</button>
            </>}>
            <p>Deja guardados los valores que calculó la app, para que la evaluación no cambie si después cambian los datos (por ejemplo, la HILU o el personal a cargo). Lo del Excel y lo escrito a mano se conserva, y después del cierre se puede seguir editando.</p>
            <label className="block"><span className="font-bold text-[#324354]">Mes</span>
                <select value={mes} onChange={e => setMes(e.target.value)} disabled={guardando} className={CAMPO}>{meses.map(m => <option key={m} value={m}>{mesLargo(m)}</option>)}</select>
            </label>
            <p className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 font-bold">Se guardan {filas.length} valores.</p>
            {recierre > 0 && <p className="px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">Este mes ya tiene {recierre} valores cerrados: se reemplazan por los que la app calcula hoy.</p>}
            {faltan.length > 0 && <p className="px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">Sin dato: {faltan.join(', ')}.</p>}
            {error && <p className="font-bold text-rose-700">{error}</p>}
        </Ventana>
    );
}

// Todo queda con fecha de inicio: lo anterior se sigue midiendo como estaba
export function VentanaConfigurar({ ev, mesHoy, correo, onClose, onGuardado }: { ev: Evaluacion; mesHoy: string; correo: string | null; onClose: () => void; onGuardado: () => Promise<void> }) {
    const { config } = ev;
    const conHH = config.personas.filter(p => p.activo && p.esquema === 'supervisor');
    const [tab, setTab] = useState<'hh' | 'planta' | 'pesos'>('hh');
    const [desde, setDesde] = useState(mesHoy);
    const [empleados, setEmpleados] = useState<string[]>([]);
    const [responsables, setResponsables] = useState<Record<string, string>>({});
    const [plantas, setPlantas] = useState<Record<string, string>>({});
    const [esquema, setEsquema] = useState('supervisor');
    const [pesos, setPesos] = useState<Partial<Record<Indicador, string>>>({});
    const [guardando, setGuardando] = useState(false);
    const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
    useEffect(() => {
        let vivo = true;
        cargarEmpleados().then(e => { if (vivo) setEmpleados(e); }).catch(() => {});
        return () => { vivo = false; };
    }, []);

    const vigentes = config.pesos.filter(x => x.esquema === esquema && x.desde <= desde).sort((a, b) => b.desde.localeCompare(a.desde))[0]?.pesos ?? {};
    const peso = (i: Indicador) => pesos[i] ?? aTexto(vigentes[i]);
    const lista = INDICADORES.filter(i => (esquema === 'manuf' ? i.id === 'ns' || i.id === 'productividad' || i.id === 'ajuste' || i.id === 'destruccion' : i.id !== 'entregas'));
    const suma = Math.round(lista.reduce((a, i) => a + (Number(peso(i.id)) || 0), 0) * 10) / 10;
    const cambiosHH = conHH.filter(p => responsables[p.id]?.trim() && responsables[p.id].trim() !== responsableHH(config, p, desde));
    const cambiosPlanta = conHH.filter(p => plantas[p.id] && plantas[p.id] !== plantasDe(config.asignaciones, p.id, desde)?.[0]);
    const hayCambios = tab === 'hh' ? cambiosHH.length > 0 : tab === 'planta' ? cambiosPlanta.length > 0 : Object.keys(pesos).length > 0;
    const limpiar = () => { setResponsables({}); setPlantas({}); setPesos({}); setMensaje(null); };

    const guardar = async () => {
        setMensaje(null);
        if (!/^\d{4}-\d{2}$/.test(desde)) { setMensaje({ ok: false, texto: 'Elija el mes desde el que aplica.' }); return; }
        if (tab === 'hh') {
            const fuera = empleados.length ? cambiosHH.find(p => !empleados.includes(responsables[p.id].trim())) : null;
            if (fuera) { setMensaje({ ok: false, texto: `Elija de la lista a la persona que hace los Hora-Hora de ${fuera.nombre}.` }); return; }
        }
        setGuardando(true);
        try {
            if (tab === 'hh') for (const p of cambiosHH) await guardarResponsable(p.id, desde, responsables[p.id].trim(), correo);
            if (tab === 'planta') for (const p of cambiosPlanta) await guardarPlanta(p.id, desde, [plantas[p.id]]);
            if (tab === 'pesos') await guardarPesos(esquema, desde, Object.fromEntries(lista.map(i => [i.id, leerPct(peso(i.id)) || 0]).filter(([, v]) => v)), correo);
            await onGuardado();
            limpiar();
            setMensaje({ ok: true, texto: `Guardado. Aplica desde ${mesLargo(desde)}.` });
        } catch (e) { setMensaje({ ok: false, texto: (e as Error).message }); }
        setGuardando(false);
    };
    return (
        <Ventana chip="Configuración" titulo="Configurar indicadores" ancho="max-w-xl" fija={guardando || hayCambios} onClose={onClose}
            pie={<>
                <button onClick={onClose} disabled={guardando} className={`${BTN} bg-white border border-slate-300`}>Cerrar</button>
                <button onClick={guardar} disabled={guardando || !hayCambios || (tab === 'pesos' && suma !== 100)} className={`${BTN} bg-[#324354] text-white`}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </>}>
            <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="flex gap-1.5">
                    {([['hh', 'Hora-Hora'], ['planta', 'Planta'], ['pesos', 'Pesos']] as const).map(([id, t]) => (
                        <button key={id} onClick={() => { setTab(id); limpiar(); }} className={`h-7 px-3 rounded-lg font-bold text-[11px] cursor-pointer ${tab === id ? 'bg-[#324354] text-white' : 'bg-slate-100 hover:bg-slate-200'}`}>{t}</button>
                    ))}
                </div>
                <label className="flex items-center gap-2 font-bold text-[#324354]">Aplica desde
                    <input type="month" value={desde} onChange={e => setDesde(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1 text-xs" />
                </label>
            </div>
            {tab === 'hh' && <>
                <p className="text-slate-500">Además de los propios, de quién se suman los Hora-Hora de cada supervisor.</p>
                <datalist id="sup-empleados">{empleados.map(e => <option key={e} value={e} />)}</datalist>
                {conHH.map(p => (
                    <label key={p.id} className="grid grid-cols-[150px_1fr] items-center gap-2"><span className="font-bold">{p.nombre}</span>
                        <input list="sup-empleados" value={responsables[p.id] ?? responsableHH(config, p, desde)} onChange={e => setResponsables(r => ({ ...r, [p.id]: e.target.value }))} className="border border-slate-300 rounded-lg px-2.5 py-1.5" />
                    </label>
                ))}
            </>}
            {tab === 'planta' && <>
                <p className="text-slate-500">La planta de la que se toman nivel de servicio, productividad, calidad, ajuste y destrucción.</p>
                {conHH.map(p => (
                    <label key={p.id} className="grid grid-cols-[150px_1fr] items-center gap-2"><span className="font-bold">{p.nombre}</span>
                        <select value={plantas[p.id] ?? plantasDe(config.asignaciones, p.id, desde)?.[0] ?? ''} onChange={e => setPlantas(r => ({ ...r, [p.id]: e.target.value }))} className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                            <option value="" disabled>Sin planta</option>
                            {PLANTAS_VAR.map((x: PlantaVar) => <option key={x} value={x}>{NOMBRE_PLANTA_VAR[x]}</option>)}
                        </select>
                    </label>
                ))}
            </>}
            {tab === 'pesos' && <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <select value={esquema} onChange={e => { setEsquema(e.target.value); setPesos({}); }} aria-label="Esquema de pesos" className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-bold">
                        <option value="supervisor">Supervisores de planta</option>
                        <option value="manuf">{config.personas.filter(p => p.esquema === 'manuf').map(p => p.nombre).join(', ') || 'Manufactura'} (todas las plantas)</option>
                    </select>
                    <b className={suma === 100 ? 'text-emerald-700' : 'text-rose-700'}>Suman {suma.toLocaleString('es-CO')} %{suma !== 100 && ' (deben sumar 100 %)'}</b>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {lista.map(i => (
                        <label key={i.id} className="block"><span className="font-bold text-[11px]">{i.nombre}</span>
                            <input type="number" min={0} max={100} step="any" value={peso(i.id)} placeholder="0" onChange={e => setPesos(p => ({ ...p, [i.id]: e.target.value }))} className={CAMPO} />
                        </label>
                    ))}
                </div>
                <p className="text-slate-500">Los meses que venían en el Excel conservan sus pesos.</p>
            </>}
            {mensaje && <p className={`font-bold ${mensaje.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{mensaje.texto}</p>}
        </Ventana>
    );
}
