// Filtros del informe de junta guardados en la sesión del navegador, para que se mantengan al cambiar de hoja
// o recargar (revisión del 2026-12-14). Mismo patrón que el Consolidado comercial: se validan campo por campo
// contra el valor inicial y lo que no sea válido vuelve a ese valor.
type Stored = Record<string, string | string[]>;

export function readStoredFilters<T extends Stored>(key: string, initial: T): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const result: Stored = { ...initial };
    for (const [field, fallback] of Object.entries(initial)) {
      const value = parsed[field];
      if (Array.isArray(fallback)) result[field] = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : fallback;
      else result[field] = typeof value === "string" ? value : fallback;
    }
    return result as T;
  } catch {
    return null;
  }
}

export function storeFilters(key: string, filters: Stored) {
  try { window.sessionStorage.setItem(key, JSON.stringify(filters)); } catch { /* sin almacenamiento: los filtros no se guardan */ }
}
