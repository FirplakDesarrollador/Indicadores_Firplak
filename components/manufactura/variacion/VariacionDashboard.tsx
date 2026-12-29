'use client';

// Copia de components/indicadores/VariacionDashboard.tsx de la app de Manufactura (commit a42d8b6; sin cambios hasta 7fc1aec). Ver llm-wiki/proyectos/manufactura/variacion.md.
import React, { useEffect, useMemo, useState } from 'react';
import { DownloadCloud, Loader2, Pencil } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList, ReferenceLine } from 'recharts';
import { supabase } from '@/lib/manufactura/client';
import FiltroPbi from '@/components/manufactura/app/calidad/FiltroPbi';
import { BODEGA, CONCEPTOS_SAP, NOMBRE_PLANTA_VAR, PLANTAS_VAR, type ConceptoSap, type PlantaVar } from '@/lib/manufactura/app/variacion/reglas';
import { escalaColor } from '@/lib/manufactura/app/escalaColor';
import { UNIDADES, Variacion, colorVariacion, leerValor, type Concepto, type FilaVariacion, type Medida, type PlantaOEmpresa, type Produccion } from '@/lib/manufactura/app/variacion/calculo';
import { cargarDetalle, cargarProduccion, cargarVariacion, guardarManuales, puedeEditarVariacion, type FilaDetalle } from '@/lib/manufactura/app/variacion/datos';
import { AYUDA, MESES, conMeta, ent, esCantidad, mesCorto, mesLargo, nombreMedida, pesos, pesosTotal, signo, texto } from '@/lib/manufactura/app/variacion/formato';
import { VentanaCelda, VentanaSap, type Celda } from './VariacionVentanas';

// Tablero de Control → Variación (15/12/2026). Reemplaza el Excel "Variación 2026": ajuste de inventario, destrucción y
// entregas de indirectos por planta (SAP), contra la producción de la app. Meta = promedio de 2025 de cada planta.

const COLOR: Record<ConceptoSap, string> = { ajuste: '#0284c7', destruccion: '#d14747', entregas: '#7B8E90' };
const CORTO: Record<ConceptoSap, string> = { ajuste: 'Ajuste', destruccion: 'Destrucción', entregas: 'Indirectos' };
const COLOR_META = '#3b8f50';
const ALTO = 'h-[max(210px,calc(100dvh-430px))]';
const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const Detalle = ({ active, payload, medida }: any) => {
    if (!active || !payload?.length) return null;
    const c = payload[0].payload;
    const exacto = (n: number | null) => (medida === 'operativa' || esCantidad(medida) ? texto(medida, n) : pesosTotal(n));
    return (
        <div className="bg-white border border-slate-200 rounded-lg shadow-md p-2.5 text-[11px] min-w-[190px] space-y-0.5">
            <p className="font-black text-slate-800 mb-1 first-letter:uppercase">{c.titulo}</p>
            {medida === 'total' && CONCEPTOS_SAP.map(k => (
                <p key={k} className="flex justify-between gap-3"><span className="flex items-center gap-1 text-slate-600"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLOR[k] }} />{CORTO[k]}</span><b>{pesosTotal(c[k])}</b></p>
            ))}
            <p className="flex justify-between gap-3"><span className="text-slate-600">{nombreMedida(medida)}</span><b>{exacto(c.valor)}</b></p>
            {c.meta != null && <p className="flex justify-between gap-3"><span className="text-slate-600">Meta (prom. 2025)</span><b>{exacto(c.meta)}</b></p>}
        </div>
    );
};

export default function VariacionDashboard() {
    const hoy = hoyBogota();
    const mesHoy = hoy.slice(0, 7);

    const [filas, setFilas] = useState<FilaVariacion[]>([]);
    const [produccion, setProduccion] = useState<Produccion>(new Map());
    const [avisoProd, setAvisoProd] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [correo, setCorreo] = useState<string | null>(null);

    const [plantasSel, setPlantasSel] = useState<string[]>([]);
    const [anios, setAnios] = useState<string[]>([hoy.slice(0, 4)]);
    const [mesesSel, setMesesSel] = useState<string[]>([]); // "01".."12"
    const [medidaSel, setMedidaSel] = useState<Medida>('total');
    const [detalle, setDetalle] = useState<FilaDetalle[]>([]);
    const [errorDetalle, setErrorDetalle] = useState<string | null>(null);
    const [celda, setCelda] = useState<Celda | null>(null);
    const [abrirSap, setAbrirSap] = useState(false);
    const [version, setVersion] = useState(0); // sube al traer de SAP: recarga los artículos

    const recargar = async () => {
        try { setFilas(await cargarVariacion()); setError(null); }
        catch (e) { setError((e as Error).message); }
    };
    useEffect(() => {
        let vivo = true;
        (async () => {
            const [u, f, p] = await Promise.allSettled([supabase.auth.getUser(), cargarVariacion(), cargarProduccion()]);
            if (!vivo) return;
            if (u.status === 'fulfilled') setCorreo(u.value.data.user?.email ?? null);
            if (f.status === 'fulfilled') setFilas(f.value); else setError((f.reason as Error).message);
            if (p.status === 'fulfilled') setProduccion(p.value); else setAvisoProd(`No se pudo leer la producción de la app: ${(p.reason as Error).message}`);
            setCargando(false);
        })();
        return () => { vivo = false; };
    }, []);

    const v = useMemo(() => new Variacion(filas, produccion), [filas, produccion]);
    // Solo lectura en el portal (D3): sin "Traer de SAP" (escribe en Supabase) ni edición de valores.
    const editor = false && puedeEditarVariacion(correo);
    const plantas = useMemo<readonly PlantaVar[]>(() => (plantasSel.length ? PLANTAS_VAR.filter(p => plantasSel.includes(p)) : PLANTAS_VAR), [plantasSel]);
    const una = plantas.length === 1 ? plantas[0] : undefined;
    const todas = plantas.length === PLANTAS_VAR.length;

    const aniosDisponibles = useMemo(() => [...new Set([...filas.map(f => f.mes.slice(0, 4)), mesHoy.slice(0, 4)])].sort().reverse(), [filas, mesHoy]);
    const meses = useMemo(() => (anios.length ? [...anios].sort() : [...aniosDisponibles].reverse())
        .flatMap(a => Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}`)).filter(m => m <= mesHoy), [anios, aniosDisponibles, mesHoy]);
    const variosAnios = (anios.length || aniosDisponibles.length) > 1;
    // Sin mes elegido, los promedios son de los meses cerrados (el mes en curso está incompleto y los cambiaría)
    const periodo = useMemo(() => {
        const s = meses.filter(m => (mesesSel.length ? mesesSel.includes(m.slice(5, 7)) : m < mesHoy));
        return s.length ? s : meses;
    }, [meses, mesesSel, mesHoy]);

    // La medida elegida puede no existir para las plantas marcadas (ej. "por kg" al pasar a todas): vuelve al total
    const tarjetas: Medida[] = ['total', 'ajuste', 'destruccion', 'entregas',
        ...(una ? UNIDADES[una].slice(0, 2).flatMap(u => [u, `ind_${u}`] as Medida[]) : todas ? (['logistica', 'id', 'empresa', 'operativa'] as Medida[]) : [])];
    const medida: Medida = tarjetas.includes(medidaSel) ? medidaSel : 'total';

    useEffect(() => {
        let vivo = true;
        cargarDetalle(periodo)
            .then(d => { if (vivo) { setDetalle(d); setErrorDetalle(null); } })
            .catch(e => { if (vivo) { setDetalle([]); setErrorDetalle((e as Error).message); } });
        return () => { vivo = false; };
    }, [periodo, version]);

    const metaMedida = conMeta(medida) ? v.meta(medida, plantas) : null;
    const serie = useMemo(() => meses.map(m => ({
        mes: m, label: mesCorto(m, variosAnios), titulo: mesLargo(m) + (m === mesHoy ? ' (en curso)' : ''), valor: v.mes(medida, m, plantas), meta: metaMedida,
        ajuste: v.mes('ajuste', m, plantas), destruccion: v.mes('destruccion', m, plantas), entregas: v.mes('entregas', m, plantas),
    })), [meses, v, medida, plantas, metaMedida, variosAnios, mesHoy]);

    // Entre plantas solo se comparan pesos e indirectos por pieza; las demás medidas muestran la equivalente
    const medidaPlanta: Medida = medida === 'ajuste' || medida === 'destruccion' || medida === 'entregas' || medida === 'ind_piezas' ? medida : medida.startsWith('ind_') ? 'entregas' : 'total';
    const porPlanta = useMemo(() => PLANTAS_VAR.map(p => ({
        planta: p, titulo: NOMBRE_PLANTA_VAR[p], valor: v.periodo(medidaPlanta, periodo, [p]), meta: v.meta(medidaPlanta, [p]),
        ajuste: v.periodo('ajuste', periodo, [p]), destruccion: v.periodo('destruccion', periodo, [p]), entregas: v.periodo('entregas', periodo, [p]),
    })), [v, medidaPlanta, periodo]);

    // Artículos: los del concepto elegido (o los tres) en el periodo y las plantas
    const articulos = useMemo(() => {
        const conceptos: ConceptoSap[] = medida === 'ajuste' || medida === 'destruccion' || medida === 'entregas' ? [medida] : medida.startsWith('ind_') ? ['entregas'] : [...CONCEPTOS_SAP];
        const m = new Map<string, { codigo: string; nombre: string; valor: number; cantidad: number }>();
        for (const d of detalle) {
            if (!conceptos.includes(d.concepto) || !plantas.includes(d.planta as PlantaVar)) continue;
            const x = m.get(d.item_code);
            if (x) { x.valor += d.valor; x.cantidad += d.cantidad; } else m.set(d.item_code, { codigo: d.item_code, nombre: d.item_name || d.item_code, valor: d.valor, cantidad: d.cantidad });
        }
        return [...m.values()].sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)).slice(0, 25);
    }, [detalle, medida, plantas]);
    const mayor = Math.abs(articulos[0]?.valor || 1);
    const mesesConDetalle = new Set(detalle.map(d => d.mes)).size;

    const elegirMes = (m?: string) => {
        if (!m) return;
        if (mesesSel.length === 1 && mesesSel[0] === m.slice(5, 7) && anios.length === 1) { setMesesSel([]); return; }
        setAnios([m.slice(0, 4)]);
        setMesesSel([m.slice(5, 7)]);
    };
    const elegirPlanta = (p?: PlantaVar) => { if (p) setPlantasSel(s => (s.length === 1 && s[0] === p ? [] : [p])); };
    const tenue = (m: string) => mesesSel.length > 0 && !periodo.includes(m);
    const sapHasta = filas.filter(f => f.mes === mesHoy && f.sap_hasta).map(f => f.sap_hasta as string).sort().pop();

    if (cargando) return <div className="bg-white rounded-2xl p-10 border border-[#e2ded5] flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Cargando variación…</div>;

    return (
        <section className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-sm border border-[#e2ded5] space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-2 border-b border-slate-100 text-xs">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-black text-[#324354]">Variación de Manufactura</h2>
                        {editor && (
                            <button onClick={() => setAbrirSap(true)} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold bg-[#324354] hover:bg-[#25323f] text-white cursor-pointer">
                                <DownloadCloud className="w-3.5 h-3.5" /> Traer de SAP
                            </button>
                        )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        {una ? `${NOMBRE_PLANTA_VAR[una]} (bodega ${BODEGA[una]})` : todas ? 'Todas las plantas' : plantas.map(p => NOMBRE_PLANTA_VAR[p]).join(', ')}
                        {', '}{periodo.length === 1 ? mesLargo(periodo[0]) : `promedio de ${periodo.length} meses`}
                        {sapHasta && `. ${mesLargo(mesHoy)} con SAP al ${sapHasta.split('-').reverse().join('/')}`}
                    </p>
                </div>
                <div className="flex items-start gap-2 flex-wrap">
                    <FiltroPbi titulo="Planta" seleccion={plantasSel} opciones={PLANTAS_VAR.map(p => ({ value: p, label: NOMBRE_PLANTA_VAR[p] }))} onChange={setPlantasSel} onBorrar={() => setPlantasSel([])} puedeBorrar={plantasSel.length > 0} />
                    <FiltroPbi titulo="Año" seleccion={anios} opciones={aniosDisponibles.map(a => ({ value: a, label: a }))} onChange={a => { setAnios(a); setMesesSel([]); }} onBorrar={() => { setAnios([]); setMesesSel([]); }} puedeBorrar={anios.length > 0} />
                    <FiltroPbi titulo="Mes" seleccion={mesesSel} opciones={[...new Set(meses.map(m => m.slice(5, 7)))].sort().map(m => ({ value: m, label: MESES[Number(m) - 1] }))} onChange={setMesesSel} onBorrar={() => setMesesSel([])} puedeBorrar={mesesSel.length > 0} />
                </div>
            </div>

            {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
            {avisoProd && <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{avisoProd}</p>}

            {/* Tarjetas: clic = la gráfica y los artículos muestran esa medida */}
            <div className={`grid grid-cols-2 md:grid-cols-4 gap-2 ${tarjetas.length === 6 ? 'lg:grid-cols-6' : tarjetas.length === 8 ? 'lg:grid-cols-8' : ''}`}>
                {tarjetas.map(m => {
                    const valor = v.periodo(m, periodo, plantas), meta = conMeta(m) ? v.meta(m, plantas) : null;
                    return (
                        <button key={m} onClick={() => setMedidaSel(medida === m ? 'total' : m)} title={[AYUDA[m], m !== 'operativa' && !esCantidad(m) ? pesosTotal(valor) : null].filter(Boolean).join(': ')}
                            className={`text-left px-2 py-1.5 rounded-xl border shadow-2xs cursor-pointer transition min-w-0 ${m === medida ? 'border-[#324354] ring-2 ring-[#324354] bg-white' : 'border-slate-200 bg-slate-50 hover:bg-white'}`}>
                            <p className="text-[8px] font-bold uppercase text-slate-500 truncate">{nombreMedida(m, una)}</p>
                            <p className="flex items-baseline justify-between gap-1">
                                <span className="text-sm 2xl:text-base font-black leading-tight whitespace-nowrap" style={{ color: meta == null ? '#324354' : colorVariacion(valor, meta) }}>{texto(m, valor)}</span>
                                {meta != null && <span className="text-[8px] font-bold text-slate-400 whitespace-nowrap" title={`Meta: promedio mensual de 2025 (${m === 'operativa' ? texto(m, meta) : pesosTotal(meta)})`}>meta {Math.abs(meta) >= 1e7 ? pesos(meta, 0) : texto(m, meta)}</span>}
                            </p>
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                {/* Por mes */}
                <div className="lg:col-span-6 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate">{nombreMedida(medida, una)} por mes</h3>
                        {medida === 'total' && (
                            <div className="flex gap-2 text-[9px] font-bold text-slate-600">
                                {CONCEPTOS_SAP.map(k => <span key={k} className="flex items-center gap-1 whitespace-nowrap"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLOR[k] }} />{CORTO[k]}</span>)}
                                <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-[#324354]" />Total</span>
                            </div>
                        )}
                    </div>
                    <div className={ALTO}>
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={serie} stackOffset="sign" margin={{ top: 18, right: 8, left: 0, bottom: 0 }} onClick={(e: any) => elegirMes(serie[Number(e?.activeIndex ?? NaN)]?.mes)} style={{ cursor: 'pointer' }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={variosAnios ? 'preserveStartEnd' : 0} />
                                <YAxis tick={{ fontSize: 10 }} width={58} tickFormatter={n => (medida === 'operativa' ? `${n} %` : esCantidad(medida) ? ent(n) : pesos(n, 0))} />
                                <Tooltip content={<Detalle medida={medida} />} />
                                <ReferenceLine y={0} ifOverflow="extendDomain" stroke="#94a3b8" />
                                {medida === 'total' && CONCEPTOS_SAP.map(k => (
                                    <Bar key={k} dataKey={k} stackId="a" fill={COLOR[k]} isAnimationActive={false}>{serie.map(s => <Cell key={s.mes} fillOpacity={tenue(s.mes) ? 0.3 : 0.85} />)}</Bar>
                                ))}
                                {medida === 'total' && (
                                    <Line dataKey="valor" stroke="#324354" strokeWidth={2} dot={{ r: 3, fill: '#324354' }} isAnimationActive={false}>
                                        <LabelList dataKey="valor" position="bottom" offset={8} formatter={(n: any) => pesos(n, Math.abs(n) >= 1e8 ? 0 : 1)} style={{ fontSize: 9, fontWeight: 800, fill: '#324354', stroke: '#fff', strokeWidth: 3, paintOrder: 'stroke' }} />
                                    </Line>
                                )}
                                {medida !== 'total' && (
                                    <Bar dataKey="valor" isAnimationActive={false}>
                                        {serie.map(s => <Cell key={s.mes} fill={conMeta(medida) ? colorVariacion(s.valor, metaMedida) : '#7B8E90'} fillOpacity={tenue(s.mes) ? 0.3 : 1} />)}
                                        <LabelList dataKey="valor" position="top" formatter={(n: any) => texto(medida, n)} style={{ fontSize: 9, fontWeight: 800, fill: '#334155' }} />
                                    </Bar>
                                )}
                                {metaMedida != null && <ReferenceLine y={metaMedida} ifOverflow="extendDomain" stroke={COLOR_META} strokeDasharray="4 4" strokeWidth={1.5} />}
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Por planta */}
                <div className="lg:col-span-3 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200 min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate" title={`${nombreMedida(medidaPlanta)} por planta`}>{nombreMedida(medidaPlanta)} por planta</h3>
                    <div className={ALTO}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={porPlanta} margin={{ top: 18, right: 4, left: 4, bottom: 0 }} onClick={(e: any) => elegirPlanta(porPlanta[Number(e?.activeIndex ?? NaN)]?.planta)} style={{ cursor: 'pointer' }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                <XAxis dataKey="planta" tick={{ fontSize: 10, fontWeight: 700 }} interval={0} />
                                <YAxis hide domain={[(min: number) => Math.min(0, min * 1.12), (max: number) => Math.max(0, max * 1.12)]} />
                                <Tooltip content={<Detalle medida={medidaPlanta} />} />
                                <ReferenceLine y={0} stroke="#94a3b8" />
                                <Bar dataKey="valor" isAnimationActive={false}>
                                    {porPlanta.map(p => <Cell key={p.planta} fill={colorVariacion(p.valor, p.meta)} fillOpacity={plantas.includes(p.planta) ? 1 : 0.3} />)}
                                    <LabelList dataKey="valor" position="top" formatter={(n: any) => texto(medidaPlanta, n)} style={{ fontSize: 9, fontWeight: 800, fill: '#334155' }} />
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Artículos */}
                <div className="lg:col-span-3 bg-white rounded-xl p-2.5 shadow-xs border border-slate-200 min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-[#324354] truncate" title="Suma del periodo según SAP">Artículos que más pesan</h3>
                    <div className={`${ALTO} overflow-y-auto space-y-1.5 pr-1`}>
                        {errorDetalle && <p className="text-[11px] text-rose-700">{errorDetalle}</p>}
                        {!errorDetalle && !articulos.length && <p className="text-[11px] text-slate-500 pt-6 text-center">Sin artículos de SAP para este periodo.{editor && ' Use «Traer de SAP» para cargarlos.'}</p>}
                        {articulos.length > 0 && mesesConDetalle < periodo.length && <p className="text-[9px] text-amber-700 font-bold">Con artículos en {mesesConDetalle} de {periodo.length} meses</p>}
                        {articulos.map(a => (
                            <div key={a.codigo} title={`${a.codigo}: ${a.nombre}. Cantidad ${a.cantidad.toLocaleString('es-CO', { maximumFractionDigits: 2 })}`}>
                                <p className="flex justify-between gap-2 text-[10px] leading-tight"><span className="truncate text-slate-700">{a.nombre}</span><b className="whitespace-nowrap" style={{ color: a.valor < 0 ? '#b03535' : COLOR_META }}>{pesos(a.valor)}</b></p>
                                <div className="h-1 rounded bg-slate-100"><div className="h-1 rounded" style={{ width: `${(Math.abs(a.valor) / mayor) * 100}%`, backgroundColor: a.valor < 0 ? '#d14747' : '#59a96a' }} /></div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <Resumen v={v} meses={meses} periodo={periodo} plantas={plantas} variosAnios={variosAnios} mesHoy={mesHoy} onCelda={setCelda} editor={editor} correo={correo} onGuardado={recargar} />

            {celda && <VentanaCelda celda={celda} v={v} editor={editor} correo={correo} onClose={() => setCelda(null)} onGuardado={async () => { await recargar(); setCelda(null); }} />}
            {abrirSap && <VentanaSap meses={[...new Set([mesHoy, ...[...meses].reverse()])]} inicial={periodo.length === 1 ? periodo[0] : mesHoy} hoy={hoy} correo={correo} onClose={() => setAbrirSap(false)} onListo={async () => { await recargar(); setVersion(x => x + 1); }} />}
        </section>
    );
}

// Resumen: solo estas filas van sombreadas, de rojo (el peor mes) a verde (el mejor), como la escala de color de Excel
const SOMBREADAS: Medida[] = ['total', 'ind_piezas'];

interface Bloque { id: string; titulo: string; ps: readonly PlantaVar[]; planta: PlantaOEmpresa | null; filas: Medida[] }

// Tabla como la hoja "Resumen" del Excel. Clic en un valor: de dónde sale. "Editar valores": todas las casillas se
// vuelven editables (en pesos completos) y se guardan juntas; una casilla vacía vuelve al valor automático.
function Resumen({ v, meses, periodo, plantas, variosAnios, mesHoy, onCelda, editor, correo, onGuardado }: { v: Variacion; meses: string[]; periodo: string[]; plantas: readonly PlantaVar[]; variosAnios: boolean; mesHoy: string; onCelda: (c: Celda) => void; editor: boolean; correo: string | null; onGuardado: () => Promise<void> }) {
    const [editando, setEditando] = useState(false);
    const [cambios, setCambios] = useState<Map<string, string>>(new Map()); // mes|planta|concepto → lo escrito
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const escribir = (k: string, t: string, original: string) => setCambios(m => { const n = new Map(m); if (t === original) n.delete(k); else n.set(k, t); return n; });
    const salir = () => { setEditando(false); setCambios(new Map()); setError(null); };
    const guardar = async () => {
        setGuardando(true);
        setError(null);
        try {
            await guardarManuales([...cambios].map(([k, t]) => {
                const [mes, planta, concepto] = k.split('|') as [string, PlantaOEmpresa, Concepto];
                return { mes, planta, concepto, valor_manual: leerValor(concepto, t), nota: v.fila(mes, planta, concepto)?.nota ?? null };
            }), correo);
            await onGuardado();
            salir();
        } catch (e) { setError((e as Error).message); }
        setGuardando(false);
    };
    const empresa = plantas.length === PLANTAS_VAR.length;
    const bloques: Bloque[] = plantas.map(p => ({ id: p, titulo: `${NOMBRE_PLANTA_VAR[p]} (${BODEGA[p]})`, ps: [p], planta: p, filas: [...CONCEPTOS_SAP, 'total', ...UNIDADES[p], ...UNIDADES[p].map(u => `ind_${u}` as Medida)] }));
    if (plantas.length > 1) bloques.push({ id: 'SUMA', titulo: empresa ? 'Manufactura' : 'Plantas elegidas', ps: plantas, planta: null, filas: [...CONCEPTOS_SAP, 'total'] });
    if (empresa) bloques.push({ id: 'EMPRESA', titulo: 'Empresa', ps: PLANTAS_VAR, planta: 'EMPRESA', filas: ['logistica', 'id', 'empresa', 'ventas', 'contribucion', 'operativa'] });
    const editable = (m: Medida) => m !== 'total' && m !== 'empresa' && m !== 'operativa' && !m.startsWith('ind_');
    // Pesos en miles; indirectos por unidad, en pesos
    const numero = (m: Medida, n: number | null) => (n == null ? '' : m === 'operativa' ? texto(m, n) : `${signo(n)}${ent(Math.abs(esCantidad(m) || m.startsWith('ind_') ? n : n / 1000))}`);
    return (
        <div className={`bg-white rounded-xl p-2.5 shadow-xs border ${editando ? 'border-amber-500 ring-4 ring-amber-100' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h3 className="text-xs sm:text-sm font-black text-[#324354]">Resumen mensual <span className="text-[10px] font-medium text-slate-500">{editando ? 'Escriba los valores en pesos completos. Los gastos se guardan en negativo. Si borra una casilla, vuelve al valor automático.' : 'En miles de pesos; los indirectos por unidad, en pesos. Toque un valor para ver de dónde sale.'}</span></h3>
                {editor && !editando && <button onClick={() => setEditando(true)} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#324354] hover:bg-[#25323f] text-white cursor-pointer"><Pencil className="w-3.5 h-3.5" /> Editar valores</button>}
                {editando && (
                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-[10px] font-black uppercase text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">Modo edición</span>
                        <button onClick={salir} disabled={guardando} className="px-2.5 py-1 rounded-lg font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50">Cancelar</button>
                        <button onClick={guardar} disabled={guardando || !cambios.size} className="px-2.5 py-1 rounded-lg font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer disabled:opacity-50 disabled:cursor-default">{guardando ? 'Guardando…' : `Guardar${cambios.size ? ` (${cambios.size})` : ''}`}</button>
                    </div>
                )}
            </div>
            {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-1">{error}</p>}
            <div className="overflow-x-auto">
                <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                        <tr className="text-[9.5px] uppercase text-slate-500">
                            <th className="sticky left-0 bg-white text-left font-black py-1 pr-2 min-w-[140px] z-10">Concepto</th>
                            {meses.map(m => <th key={m} className={`text-right font-black px-1.5 whitespace-nowrap ${periodo.includes(m) || m === mesHoy ? '' : 'opacity-50'}`}>{mesCorto(m, variosAnios)}{m === mesHoy && '*'}</th>)}
                            <th className="text-right font-black px-1.5 bg-[#F6F3EE] whitespace-nowrap">Prom.</th>
                            <th className="text-right font-black px-1.5 bg-[#F6F3EE] whitespace-nowrap" title="Promedio mensual de 2025">Meta</th>
                        </tr>
                    </thead>
                    {bloques.map(b => (
                        <tbody key={b.id}>
                            <tr><td colSpan={meses.length + 3} className="bg-[#324354] text-white font-black text-[10px] uppercase tracking-wide px-2 py-1"><span className="sticky left-2">{b.titulo}</span></td></tr>
                            {b.filas.map(m => {
                                if (m.endsWith('metros') && !meses.some(x => v.mes('metros', x, b.ps))) return null;
                                const meta = conMeta(m) ? v.meta(m, b.ps) : null, prom = v.periodo(m, periodo, b.ps);
                                const fuerte = m === 'ind_piezas' || (!editable(m) && !m.startsWith('ind_'));
                                // El mes en curso va sin sombra: está incompleto y correría la escala
                                const fondo = SOMBREADAS.includes(m) ? escalaColor(meses.filter(x => x !== mesHoy).map(x => v.mes(m, x, b.ps))) : () => undefined;
                                return (
                                    <tr key={m} className={`border-b border-slate-100 ${fuerte ? 'font-black bg-slate-50' : ''}`}>
                                        <td className={`sticky left-0 z-10 py-0.5 pr-2 whitespace-nowrap text-black ${fuerte ? 'bg-slate-50' : 'bg-white'}`} title={AYUDA[m]}>{nombreMedida(m, b.ps.length === 1 ? b.ps[0] : undefined)}</td>
                                        {meses.map(x => {
                                            const n = v.mes(m, x, b.ps), destino = editable(m) ? b.planta : null;
                                            const f = destino ? v.fila(x, destino, m as Concepto) : null;
                                            if (editando && destino) {
                                                const k = `${x}|${destino}|${m}`, original = n == null ? '' : String(Math.round(n)), escrito = cambios.get(k);
                                                return (
                                                    <td key={x} className="px-0.5 py-0.5">
                                                        <input type="number" step="any" value={escrito ?? original} disabled={guardando} onChange={e => escribir(k, e.target.value, original)}
                                                            aria-label={`${nombreMedida(m)} ${mesLargo(x)}`}
                                                            className={`w-[88px] text-right tabular-nums rounded border px-1 py-0.5 outline-none focus:ring-2 focus:ring-amber-200 ${escrito != null ? 'border-amber-500 bg-amber-50 font-bold' : 'border-slate-300 bg-white'}`} />
                                                    </td>
                                                );
                                            }
                                            return (
                                                <td key={x} title={f?.nota || undefined} style={{ backgroundColor: x === mesHoy ? undefined : fondo(n) }}
                                                    onClick={destino ? () => onCelda({ mes: x, planta: destino, concepto: m as Concepto }) : undefined}
                                                    className={`text-right px-1.5 tabular-nums whitespace-nowrap text-black ${periodo.includes(x) || x === mesHoy ? '' : 'opacity-50'} ${destino ? 'cursor-pointer hover:bg-[#F6F3EE]' : ''}`}>
                                                    {f && (f.nota || f.valor_manual != null) && <span className={f.valor_manual != null ? 'text-amber-600' : 'text-sky-600'}>• </span>}{numero(m, n) || <span className="text-slate-300">—</span>}
                                                </td>
                                            );
                                        })}
                                        <td className="text-right px-1.5 tabular-nums whitespace-nowrap bg-[#F6F3EE] font-bold text-black">{numero(m, prom) || '—'}</td>
                                        <td className="text-right px-1.5 tabular-nums whitespace-nowrap bg-[#F6F3EE] text-black">{numero(m, meta) || '—'}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    ))}
                </table>
            </div>
            <p className="text-[9.5px] text-slate-500 mt-1"><span className="text-amber-600">•</span> escrito a mano <span className="text-sky-600 ml-2">•</span> con nota{meses.includes(mesHoy) && <span className="ml-2">* mes en curso: no entra en los promedios ni en el sombreado</span>}<span className="ml-2">Variación total e indirectos por pieza: rojo, el peor mes de la fila; verde, el mejor</span></p>
        </div>
    );
}
