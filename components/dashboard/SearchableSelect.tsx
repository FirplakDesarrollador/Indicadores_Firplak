"use client";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import type { FilterOption } from "@/lib/dashboard/options";

// Desplegable de selección única con buscador (mismo estilo que MultiSelectFilter).
// La búsqueda ignora mayúsculas y tildes. Teclado: ↑/↓ para moverse, Enter para elegir, Esc para cerrar.

const normalize = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function SearchableSelect({
  label,
  value,
  options,
  emptyValue,
  emptyLabel,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: string;
  options: FilterOption[];
  /** Valor de la opción "vacía" (por ejemplo "Todos"); se muestra primero con `emptyLabel`. */
  emptyValue: string;
  emptyLabel: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const labelId = useId();
  const listId = useId();

  const allOptions = useMemo(
    () => [{ value: emptyValue, label: emptyLabel }, ...options.filter((o) => o.value !== emptyValue)],
    [emptyValue, emptyLabel, options],
  );
  const normalizedQuery = normalize(query);
  const visible = normalizedQuery
    ? allOptions.filter((o) => normalize(o.label).includes(normalizedQuery))
    : allOptions;
  const selectedLabel = allOptions.find((o) => o.value === value)?.label ?? value;

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    return () => document.removeEventListener("mousedown", handlePointer);
  }, [open]);

  // Al abrir, el foco empieza en la opción elegida.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(Math.max(0, allOptions.findIndex((o) => o.value === value)));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (next: string) => {
    onChange(next);
    close();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(visible.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (visible[active]) choose(visible[active].value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  return (
    <div className={`multi-select searchable-select ${className ?? ""}`} ref={rootRef}>
      <span className="multi-select-label" id={labelId}>{label}</span>
      <button
        ref={triggerRef}
        type="button"
        className={`multi-select-trigger ${value !== emptyValue ? "has-value" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${listId}-value`}
        disabled={disabled}
      >
        <span id={`${listId}-value`} title={selectedLabel}>{selectedLabel}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="multi-select-panel">
          <div className="multi-select-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Buscar..."
              aria-label={`Buscar en ${label.toLowerCase()}`}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
              autoFocus
            />
          </div>
          <ul className="multi-select-list" id={listId} role="listbox" aria-labelledby={labelId} ref={listRef}>
            {visible.map((option, index) => {
              const selected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={selected}
                  className={`searchable-select-option ${index === active ? "is-active" : ""} ${selected ? "is-selected" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option.value)}
                >
                  <span className="multi-select-option-text">{option.label}</span>
                  {selected && <Check size={14} aria-hidden="true" />}
                </li>
              );
            })}
            {!visible.length && <li className="multi-select-empty">Sin coincidencias</li>}
          </ul>
          <div className="multi-select-footer">
            <span>
              {normalizedQuery ? `${visible.length} de ${allOptions.length - 1}` : `${allOptions.length - 1} opciones`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
