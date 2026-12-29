'use client';

// Copia de components/indicadores/VariacionVentanas.tsx de la app de Manufactura (commit a42d8b6; sin cambios hasta 7fc1aec). Ver llm-wiki/proyectos/manufactura/variacion.md.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BODEGA, CONCEPTOS_SAP, NOMBRE_PLANTA_VAR } from '@/lib/manufactura/app/variacion/reglas';
import { NOMBRE_CONCEPTO, leerValor, type Concepto, type PlantaOEmpresa, type Variacion } from '@/lib/manufactura/app/variacion/calculo';
import { guardarManuales, traerDeSap } from '@/lib/manufactura/app/variacion/datos';
import { ent, esCantidad, mesLargo, pesosTotal } from '@/lib/manufactura/app/variacion/formato';

export interface Celda { mes: string; planta: PlantaOEmpresa; concepto: Concepto }

const fechaCorta = (f: string) => f.split('-').reverse().join('/');
const BTN = 'px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';
const CAMPO = 'mt-1 w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm';

function Ventana({ titulo, chip, ocupada, editando = false, onClose, children, pie }: { titulo: string; chip: string; ocupada: boolean; editando?: boolean; onClose: () => void; children: React.ReactNode; pie?: React.ReactNode }) {
    const fija = ocupada || editando; // con cambios sin guardar, ni Escape ni el clic en el fondo cierran
    useEffect(() => {
        const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !fija) onClose(); };
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, [fija, onClose]);
    return (
        <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-2 sm:p-5 overflow-y-auto" onMouseDown={e => { if (e.target === e.currentTarget && !fija) onClose(); }}>
            <div className="bg-white rounded-2xl border-2 border-[#324354] shadow-2xl w-full max-w-md overflow-hidden">
                <div className="flex items-start justify-between gap-2 p-4 pb-2">
                    <div>
                        <span className="text-[10px] font-black uppercase text-[#324354] bg-[#324354]/10 px-2 py-0.5 rounded-md">{chip}</span>
                        <h3 className="text-lg font-black text-[#324354] mt-1">{titulo}</h3>
                    </div>
                    <button onClick={onClose} disabled={ocupada} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-slate-100 disabled:opacity-30 cursor-pointer"><X className="w-5 h-5" /></button>
                </div>
                <div className="px-4 pb-4 space-y-3 text-xs text-slate-700">{children}</div>
                {pie && <div className="bg-[#F6F3EE] border-t border-[#e2ded5] px-4 py-3 flex justify-end gap-2">{pie}</div>}
            </div>
        </div>
    );
}

// De dónde sale un valor (Excel, SAP o producción de la app), el escrito a mano y su nota
export function VentanaCelda({ celda, v, editor, correo, onClose, onGuardado }: { celda: Celda; v: Variacion; editor: boolean; correo: string | null; onClose: () => void; onGuardado: () => Promise<void> }) {
    const { mes, planta, concepto } = celda;
    const f = v.fila(mes, planta, concepto), app = v.app(mes, planta, concepto);
    const esSap = (CONCEPTOS_SAP as readonly string[]).includes(concepto);
    const auto = v.automatico(mes, planta, concepto);
    const usado = f?.valor_manual != null ? 'manual' : f?.valor_excel != null ? 'excel' : f?.valor_sap != null ? 'sap' : app != null ? 'app' : null;
    const valor0 = f?.valor_manual != null ? String(f.valor_manual) : '', nota0 = f?.nota || '';
    const [valor, setValor] = useState(valor0);
    const [nota, setNota] = useState(nota0);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const manual = leerValor(concepto, valor);
    const cambio = valor !== valor0 || nota !== nota0;
    const ver = (x: number | null | undefined) => (x == null ? '—' : esCantidad(concepto) ? ent(x) : pesosTotal(x));

    const guardar = async () => {
        setGuardando(true);
        setError(null);
        try {
            await guardarManuales([{ mes, planta, concepto, valor_manual: manual, nota: nota.trim() || null }], correo);
            await onGuardado();
        } catch (e) { setError((e as Error).message); setGuardando(false); }
    };
    const renglon = (id: string, t: string, x: number | null | undefined) => (
        <p className={`flex justify-between gap-3 px-2.5 py-1.5 rounded-lg border ${usado === id ? 'bg-slate-50 border-[#324354]/40 font-black text-[#324354]' : 'border-slate-200'}`}>
            <span>{t}{usado === id && ' (en uso)'}</span><span className="tabular-nums">{ver(x)}</span>
        </p>
    );
    return (
        <Ventana chip={planta === 'EMPRESA' ? 'Empresa' : NOMBRE_PLANTA_VAR[planta]} titulo={`${NOMBRE_CONCEPTO[concepto]}, ${mesLargo(mes)}`} ocupada={guardando} editando={editor && cambio} onClose={onClose}
            pie={editor ? <>
                <button onClick={onClose} disabled={guardando} className={`${BTN} bg-white border border-slate-300`}>Cancelar</button>
                <button onClick={guardar} disabled={guardando || !cambio} className={`${BTN} bg-[#324354] text-white`}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </> : undefined}>
            <div className="space-y-1">
                {f?.valor_excel != null && renglon('excel', 'Excel Variación', f.valor_excel)}
                {esSap && renglon('sap', `SAP${f?.sap_hasta ? ` al ${fechaCorta(f.sap_hasta)}` : ''}`, f?.valor_sap)}
                {planta !== 'EMPRESA' && !esSap && renglon('app', 'Producción registrada en la app', app)}
            </div>
            {editor ? <>
                <label className="block">
                    <span className="font-bold text-[#324354]">Valor escrito a mano {auto != null && <span className="font-medium text-slate-500">(vacío: se usa el automático)</span>}</span>
                    <input type="number" step="any" value={valor} placeholder={auto == null ? '' : String(Math.round(auto))} onChange={e => setValor(e.target.value)} className={CAMPO} />
                </label>
                <label className="block">
                    <span className="font-bold text-[#324354]">Nota (opcional)</span>
                    <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} maxLength={500} placeholder="Ej.: conteo corregido en la bodega" className={CAMPO} />
                </label>
            </> : f?.nota && <p className="bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-2">{f.nota}</p>}
            <p className="flex justify-between px-2.5 py-2 rounded-lg bg-[#324354] text-white font-black text-sm"><span>Valor del mes</span><span>{ver(manual ?? auto)}</span></p>
            {f?.valor_manual != null && <p className="text-[10px] text-slate-500">Escrito por {f.actualizado_por || '—'}</p>}
            {error && <p className="font-bold text-rose-700">{error}</p>}
        </Ventana>
    );
}

export function VentanaSap({ meses, inicial, hoy, correo, onClose, onListo }: { meses: string[]; inicial: string; hoy: string; correo: string | null; onClose: () => void; onListo: () => Promise<void> }) {
    const [mes, setMes] = useState(inicial);
    const [avance, setAvance] = useState<{ hecho: number; total: number } | null>(null);
    const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
    const traer = async () => {
        setResultado(null);
        setAvance({ hecho: 0, total: 1 });
        try {
            const r = await traerDeSap(mes, hoy, correo, (hecho, total) => setAvance({ hecho, total }));
            await onListo();
            setResultado({ ok: true, texto: `Listo: ${ent(r.articulos)} artículos, con movimientos hasta el ${fechaCorta(r.hasta)}.` });
        } catch (e) { setResultado({ ok: false, texto: (e as Error).message }); }
        setAvance(null);
    };
    return (
        <Ventana chip="SAP, solo consulta" titulo="Traer movimientos de SAP" ocupada={!!avance} onClose={onClose}
            pie={<>
                <button onClick={onClose} disabled={!!avance} className={`${BTN} bg-white border border-slate-300`}>Cerrar</button>
                <button onClick={traer} disabled={!!avance} className={`${BTN} bg-[#324354] text-white`}>{avance ? 'Consultando…' : 'Traer'}</button>
            </>}>
            <p>Trae destrucciones, entregas de indirectos y ajustes de inventario de las bodegas {Object.values(BODEGA).join(', ')}. Los valores escritos a mano y las notas se conservan.</p>
            <label className="block">
                <span className="font-bold text-[#324354]">Mes</span>
                <select value={mes} onChange={e => setMes(e.target.value)} disabled={!!avance} className={CAMPO}>{meses.map(m => <option key={m} value={m}>{mesLargo(m)}</option>)}</select>
            </label>
            <p className="text-[11px] text-slate-500">Los meses que ya están en el Excel siguen mostrando el valor del Excel; el de SAP queda para comparar.</p>
            {avance && (
                <div>
                    <div className="h-2 rounded bg-slate-100 overflow-hidden"><div className="h-2 bg-[#59a96a] transition-all" style={{ width: `${(avance.hecho / avance.total) * 100}%` }} /></div>
                    <p className="mt-1">Consulta {avance.hecho} de {avance.total}. No cierre esta página.</p>
                </div>
            )}
            {resultado && <p className={`font-bold ${resultado.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{resultado.texto}</p>}
        </Ventana>
    );
}
