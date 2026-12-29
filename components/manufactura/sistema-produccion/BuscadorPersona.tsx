'use client';
// Copia de components/sistema-produccion/BuscadorPersona.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/manufactura/sistema-produccion.md.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

/**
 * Buscador de una sola persona para la barra de filtros del Sistema de Producción.
 * Más ancho que los FiltroPbi, con campo de texto para escribir (autocompletar) y cada
 * nombre en un solo renglón. Seleccionar reemplaza (filtro de una persona a la vez).
 */
export default function BuscadorPersona({ value, opciones, onChange }: {
    value: string | null;
    opciones: string[];
    onChange: (v: string | null) => void;
}) {
    const [abierto, setAbierto] = useState(false);
    const [texto, setTexto] = useState('');
    const ref = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const fuera = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
        document.addEventListener('mousedown', fuera);
        return () => document.removeEventListener('mousedown', fuera);
    }, []);
    useEffect(() => { if (abierto) { setTexto(''); setTimeout(() => inputRef.current?.focus(), 10); } }, [abierto]);

    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const filtradas = texto ? opciones.filter(o => norm(o).includes(norm(texto))) : opciones;

    return (
        <div ref={ref} className="group relative flex-1 sm:flex-none min-w-[180px] sm:w-56">
            <div className="flex items-center justify-between">
                <span className="text-[8px] font-bold text-slate-500">Persona</span>
                <button type="button" onClick={() => onChange(null)} disabled={!value}
                    className={`p-0.5 rounded text-slate-500 hover:text-[#324354] hover:bg-slate-200 transition-opacity ${value ? 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100' : 'opacity-0 pointer-events-none'}`}
                    title="Borrar persona" aria-label="Borrar filtro Persona">
                    <X className="w-3 h-3" />
                </button>
            </div>
            <button type="button" onClick={() => setAbierto(a => !a)}
                className="w-full h-6 flex items-center justify-between gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-bold text-[#324354] outline-none hover:border-slate-400 focus:ring-2 focus:ring-[#324354]/20">
                <span className="truncate">{value || 'Todas'}</span>
                <ChevronDown className={`w-3 h-3 shrink-0 text-slate-400 transition-transform ${abierto ? 'rotate-180' : ''}`} />
            </button>
            {abierto && (
                <div className="absolute left-0 right-0 z-[60] mt-1 rounded-lg border border-slate-200 bg-white shadow-xl overflow-hidden">
                    <div className="p-1.5 border-b border-slate-100">
                        <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2">
                            <Search className="w-3 h-3 text-slate-400 shrink-0" />
                            <input ref={inputRef} type="text" value={texto} onChange={e => setTexto(e.target.value)}
                                placeholder="Escribe un nombre…" className="w-full py-1 bg-transparent text-[11px] text-[#324354] outline-none" />
                        </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto py-1">
                        <button type="button" onClick={() => { onChange(null); setAbierto(false); }}
                            className="w-full px-2.5 py-1 text-left text-[11px] font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap">
                            Todas
                        </button>
                        {filtradas.map(o => (
                            <button key={o} type="button" onClick={() => { onChange(o); setAbierto(false); }}
                                className={`w-full px-2.5 py-1 text-left text-[11px] hover:bg-slate-100 whitespace-nowrap truncate ${value === o ? 'bg-sky-50 font-bold text-[#324354]' : 'text-slate-700'}`}
                                title={o}>
                                {o}
                            </button>
                        ))}
                        {filtradas.length === 0 && <p className="px-2.5 py-2 text-[11px] text-slate-400 italic">Sin resultados</p>}
                    </div>
                </div>
            )}
        </div>
    );
}
