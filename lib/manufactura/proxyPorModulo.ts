// Elige, en cada consulta del navegador, el proxy del módulo de la página abierta (/manufactura/<módulo>).
// Cada módulo es un informe propio y tiene sus proxies (/api/manufactura/<módulo>/sb y, si lee Talento Humano,
// /api/manufactura/<módulo>/th), protegidos con su permiso. Se decide en cada consulta y no al crear el cliente,
// porque al navegar entre módulos los clientes no se recrean. Ya no hay proxy común: una consulta desde otra página
// queda en /api/manufactura/<tipo>, que no existe (404).
export type TipoProxy = "sb" | "th";

const MODULOS_CON_PROXY: Record<TipoProxy, ReadonlySet<string>> = {
  sb: new Set(["productividad", "paros", "calidad", "sistema-produccion", "rmold", "variacion", "supervisores"]),
  th: new Set(["calidad", "sistema-produccion", "supervisores"]),
};

export const origenPortal = typeof window === "undefined" ? "http://localhost" : window.location.origin;

function moduloActual(tipo: TipoProxy) {
  if (typeof window === "undefined") return null;
  const modulo = window.location.pathname.match(/^\/manufactura\/([^/]+)/)?.[1];
  return modulo && MODULOS_CON_PROXY[tipo].has(modulo) ? modulo : null;
}

export function fetchPorModulo(tipo: TipoProxy): typeof fetch {
  const comun = `${origenPortal}/api/manufactura/${tipo}/`;
  return (input, init) => {
    const modulo = moduloActual(tipo);
    if (modulo && typeof input === "string" && input.startsWith(comun)) {
      input = `${origenPortal}/api/manufactura/${modulo}/${tipo}/${input.slice(comun.length)}`;
    }
    return fetch(input, init);
  };
}
