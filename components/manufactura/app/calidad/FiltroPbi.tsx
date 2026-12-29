'use client';

// Copia de components/calidad/FiltroPbi.tsx de la app de Manufactura (commit 7fc1aec). Ver llm-wiki/proyectos/indicadores-manufactura.md.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Eraser } from 'lucide-react';

// Semana ISO (lunes a domingo), como la columna "Semana" del Power BI. Clave "AAAA-Snn".
export function semanaIso(fecha: string): { anio: number; semana: number; clave: string } {
    const [y, m, d] = fecha.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    const dia = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dia);
    const anio = t.getUTCFullYear();
    const inicio = new Date(Date.UTC(anio, 0, 1));
    const semana = Math.ceil(((t.getTime() - inicio.getTime()) / 86400000 + 1) / 7);
    return { anio, semana, clave: `${anio}-S${String(semana).padStart(2, '0')}` };
}

// Valor centinela para el estado "Ninguna" (deseleccionar todo). No coincide con ninguna opción real,
// así el gráfico queda vacío. Al pasar por padres que hacen map(Number) se vuelve NaN/"NaN": también
// se detecta porque ninguna opción real lo contiene (ver `ninguna`).
const NINGUNA_FILTRO = '\u0000__ninguna__';

// Filtro estilo Power BI: título con borrador encima y lista desplegable de selección múltiple.
// Sin nada marcado equivale a "Todas".
export default function FiltroPbi({ titulo, seleccion, opciones, onChange, onBorrar, puedeBorrar, minimoUno = false, compacto = false }: {
    titulo: string;
    seleccion: string[];
    opciones: { value: string; label: string }[];
    onChange: (v: string[]) => void;
    onBorrar: () => void;
    puedeBorrar: boolean;
    minimoUno?: boolean; // Año: siempre debe quedar al menos uno
    compacto?: boolean; // Más angosto, para encabezados con muchos controles (Saldos y Destrucciones)
}) {
    const [abierto, setAbierto] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const botonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    // El panel se dibuja con portal en posición fija para que no lo recorte ningún contenedor con overflow (p. ej. la barra de filtros de Productividad).
    const [coords, setCoords] = useState<{ left: number; top: number; width: number } | null>(null);

    useEffect(() => {
        if (!abierto) return;
        const actualizar = () => {
            const r = botonRef.current?.getBoundingClientRect();
            if (r) setCoords({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 170) });
        };
        actualizar();
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (!ref.current?.contains(t) && !panelRef.current?.contains(t)) setAbierto(false);
        };
        document.addEventListener('mousedown', onDown);
        window.addEventListener('scroll', actualizar, true);
        window.addEventListener('resize', actualizar);
        return () => {
            document.removeEventListener('mousedown', onDown);
            window.removeEventListener('scroll', actualizar, true);
            window.removeEventListener('resize', actualizar);
        };
    }, [abierto]);

    const todas = seleccion.length === 0;
    // "Ninguna": hay selección pero ninguna opción real coincide (deseleccionar todo). Robusto ante
    // padres que convierten los valores (p. ej. Año usa map(Number) → el centinela vuelve como "NaN").
    const ninguna = seleccion.length > 0 && !opciones.some(o => seleccion.includes(o.value));
    const texto = todas
        ? 'Todas'
        : ninguna
            ? 'Ninguna'
            : seleccion.length === 1
                ? opciones.find(o => o.value === seleccion[0])?.label || seleccion[0]
                : 'Varias selecciones';

    const alternar = (v: string) => {
        // Estando en "Todas" (todo marcado), al clicar una opción se desmarca esa: quedan todas menos esa.
        if (todas) { onChange(opciones.map(o => o.value).filter(x => x !== v)); return; }
        // Estando en "Ninguna" (nada marcado), al clicar una opción queda solo esa.
        if (ninguna) { onChange([v]); return; }
        const nueva = seleccion.includes(v) ? seleccion.filter(x => x !== v) : [...seleccion, v];
        if (minimoUno && nueva.length === 0) return;
        // Si quedan marcadas todas las opciones, vuelve a "Todas" (vacío).
        if (nueva.length === opciones.length) { onChange([]); return; }
        onChange(nueva);
    };

    // "Seleccionar todo" como interruptor: si todo está marcado, lo desmarca todo (Ninguna); si no, marca todo.
    const alternarTodo = () => onChange(todas ? [NINGUNA_FILTRO] : []);

    return (
        <div ref={ref} className={`group relative flex-1 sm:flex-none ${compacto ? 'min-w-[84px] sm:w-24' : 'min-w-[96px] sm:w-28'}`}>
            <div className="flex items-center justify-between h-3 mb-0.5">
                <span className="text-[8px] font-bold text-slate-500">{titulo}</span>
                <button
                    type="button"
                    onClick={onBorrar}
                    disabled={!puedeBorrar}
                    className={`p-0.5 rounded text-slate-500 hover:text-[#324354] hover:bg-slate-200 transition-opacity ${puedeBorrar ? 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100' : 'opacity-0 pointer-events-none'}`}
                    title="Borrar selecciones"
                    aria-label={`Borrar filtro ${titulo}`}
                >
                    <Eraser className="w-3 h-3" />
                </button>
            </div>
            <button
                ref={botonRef}
                type="button"
                onClick={() => setAbierto(v => !v)}
                className={`w-full h-6 bg-white border rounded px-2 text-[9px] font-semibold text-slate-800 flex items-center justify-between gap-1 ${abierto ? 'border-[#324354]' : 'border-slate-300'}`}
            >
                <span className="truncate capitalize">{texto}</span>
                <ChevronDown className={`w-3 h-3 text-slate-500 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`} />
            </button>
            {abierto && coords && createPortal(
                <div ref={panelRef} style={{ position: 'fixed', left: coords.left, top: coords.top, width: coords.width, zIndex: 2147483000 }}
                    className="max-h-64 overflow-y-auto bg-white border border-slate-300 rounded shadow-lg py-1">
                    {!minimoUno && (
                        <button type="button" onClick={alternarTodo} className="w-full px-2 py-1.5 flex items-center gap-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 text-left border-b border-slate-100">
                            <span className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${todas ? 'bg-[#324354] border-[#324354]' : 'border-slate-400'}`}>
                                {todas && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                            </span>
                            Seleccionar todo
                        </button>
                    )}
                    {opciones.length === 0 && <p className="px-2 py-1.5 text-[11px] text-slate-400 italic">Sin opciones con datos</p>}
                    {opciones.map(o => {
                        // "Todas" (nada marcado) equivale a todo seleccionado: se muestran todas las casillas marcadas.
                        const marcado = todas || seleccion.includes(o.value);
                        return (
                            <button key={o.value} type="button" onClick={() => alternar(o.value)} className="w-full px-2 py-1.5 flex items-center gap-2 text-xs text-slate-700 hover:bg-slate-100 text-left capitalize">
                                <span className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${marcado ? 'bg-[#324354] border-[#324354]' : 'border-slate-400'}`}>
                                    {marcado && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                                </span>
                                {o.label}
                            </button>
                        );
                    })}
                </div>, (typeof document !== 'undefined' && (document.fullscreenElement as HTMLElement)) || document.body)}
        </div>
    );
}
