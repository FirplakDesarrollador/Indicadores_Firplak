'use client';

// Copia de components/calidad/vigilancia/SelectorOperarioTH.tsx de la app de Manufactura (commit a42d8b6; sin cambios hasta 7fc1aec). Ver llm-wiki/proyectos/manufactura/calidad.md.
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabaseTH } from '@/lib/manufactura/clientTalentoHumano';
import { ChevronDown, Search, X, User } from 'lucide-react';

export interface EmpleadoTH {
    nombre: string;
    planta: string;
    plantaNorm: string;
}

let cachedEmpleados: EmpleadoTH[] | null = null;
let loadingPromise: Promise<EmpleadoTH[]> | null = null;

const norm = (s: string) =>
    String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

export async function cargarEmpleadosTH(): Promise<EmpleadoTH[]> {
    if (cachedEmpleados) return cachedEmpleados;
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
        try {
            const { data, error } = await supabaseTH
                .from('empleados')
                .select('nombreCompleto, planta')
                .eq('activo', true)
                .not('nombreCompleto', 'is', null)
                .order('nombreCompleto', { ascending: true });

            if (error || !data) return [];

            const vistos = new Set<string>();
            const lista: EmpleadoTH[] = [];
            for (const row of data as any[]) {
                const nombre = String(row.nombreCompleto || '').replace(/\s+/g, ' ').trim();
                if (!nombre) continue;
                const key = norm(nombre);
                if (vistos.has(key)) continue;
                vistos.add(key);
                const planta = String(row.planta || '').trim();
                lista.push({ nombre, planta, plantaNorm: norm(planta) });
            }
            cachedEmpleados = lista;
            return lista;
        } catch (err) {
            console.warn('Error cargando empleados de TH y TI:', err);
            return [];
        } finally {
            loadingPromise = null;
        }
    })();

    return loadingPromise;
}

const PLANTA_KEYWORDS: Record<string, string[]> = {
    ms: ['marmol'],
    fv: ['fibra'],
    muebles: ['muebles'],
    cefi: ['cefi'],
    moldes: ['moldes', 'calidad']
};

interface SelectorOperarioTHProps {
    value: string;
    onChange: (value: string) => void;
    planta?: 'ms' | 'fv' | 'muebles' | 'cefi' | 'moldes';
    placeholder?: string;
    required?: boolean;
}

export default function SelectorOperarioTH({
    value,
    onChange,
    planta,
    placeholder = 'Seleccionar operario...',
    required = false
}: SelectorOperarioTHProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [empleados, setEmpleados] = useState<EmpleadoTH[]>(cachedEmpleados || []);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let alive = true;
        cargarEmpleadosTH().then((list) => {
            if (alive) setEmpleados(list);
        });
        return () => {
            alive = false;
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    const { dePlanta, otros } = useMemo(() => {
        const q = norm(query);
        const kws = planta ? PLANTA_KEYWORDS[planta] || [] : [];
        const pList: EmpleadoTH[] = [];
        const oList: EmpleadoTH[] = [];

        for (const e of empleados) {
            if (q && !norm(e.nombre).includes(q) && !e.plantaNorm.includes(q)) continue;
            if (kws.length > 0 && kws.some((k) => e.plantaNorm.includes(k))) {
                pList.push(e);
            } else {
                oList.push(e);
            }
        }
        return { dePlanta: pList, otros: oList };
    }, [empleados, query, planta]);

    return (
        <div ref={containerRef} className="relative w-full">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 bg-transparent py-1.5 text-sm text-left focus:outline-none cursor-pointer"
            >
                <span className={value ? 'font-semibold text-slate-800 truncate' : 'text-slate-400 truncate'}>
                    {value || placeholder}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                    {value && (
                        <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                                e.stopPropagation();
                                onChange('');
                                setQuery('');
                            }}
                            className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
                            title="Limpiar"
                        >
                            <X size={14} />
                        </span>
                    )}
                    <ChevronDown
                        size={16}
                        className={`text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
                    />
                </div>
            </button>

            {/* Input oculto para validación HTML required si aplica */}
            {required && (
                <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={value}
                    onChange={() => {}}
                    required
                    className="sr-only"
                />
            )}

            {open && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-slate-100 bg-slate-50">
                        <div className="relative">
                            <Search
                                size={14}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                type="text"
                                autoFocus
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Buscar nombre en TH y TI..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0099e5]/30"
                            />
                        </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {dePlanta.length > 0 && (
                            <div>
                                <div className="px-3 py-1 bg-sky-50/70 text-[10px] font-black uppercase tracking-wider text-[#0099e5] sticky top-0">
                                    Personal de la planta ({dePlanta.length})
                                </div>
                                {dePlanta.map((e) => (
                                    <button
                                        key={`p-${e.nombre}`}
                                        type="button"
                                        onClick={() => {
                                            onChange(e.nombre);
                                            setQuery('');
                                            setOpen(false);
                                        }}
                                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-sky-50 transition cursor-pointer ${
                                            value === e.nombre ? 'bg-sky-50 font-bold text-[#0099e5]' : 'text-slate-700 font-medium'
                                        }`}
                                    >
                                        <span className="flex items-center gap-1.5 truncate">
                                            <User size={12} className="text-slate-400 shrink-0" />
                                            <span className="truncate">{e.nombre}</span>
                                        </span>
                                        {e.planta && (
                                            <span className="text-[10px] text-slate-400 shrink-0">{e.planta}</span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}

                        {otros.length > 0 && (
                            <div>
                                <div className="px-3 py-1 bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-500 sticky top-0">
                                    Otros empleados activos ({otros.length})
                                </div>
                                {otros.map((e) => (
                                    <button
                                        key={`o-${e.nombre}`}
                                        type="button"
                                        onClick={() => {
                                            onChange(e.nombre);
                                            setQuery('');
                                            setOpen(false);
                                        }}
                                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-sky-50 transition cursor-pointer ${
                                            value === e.nombre ? 'bg-sky-50 font-bold text-[#0099e5]' : 'text-slate-700 font-medium'
                                        }`}
                                    >
                                        <span className="truncate">{e.nombre}</span>
                                        {e.planta && (
                                            <span className="text-[10px] text-slate-400 shrink-0">{e.planta}</span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}

                        {dePlanta.length === 0 && otros.length === 0 && (
                            <p className="px-3 py-4 text-xs text-slate-400 text-center">
                                {empleados.length === 0
                                    ? 'Cargando empleados de TH y TI...'
                                    : 'No se encontraron empleados con ese nombre.'}
                            </p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
