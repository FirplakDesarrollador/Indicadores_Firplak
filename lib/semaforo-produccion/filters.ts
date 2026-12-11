export const emptyFilters = {
  search: "", planta: "", familia: "", tipoOrden: "", estado: "", bodega: "",
  colorLiberacion: "", colorProduccion: "", colorFirplak: "",
  cumplimientoLiberacion: "", cumplimientoPlanta: "", cumplimientoFirplak: "",
  fechaEntregaDesde: "", fechaEntregaHasta: "",
};

export type SemaforoFilters = typeof emptyFilters;

// La consulta y el Excel comparten exactamente los filtros aplicados; la descarga omite paginación.
export function semaforoParams(filters: SemaforoFilters, page?: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value.trim()) params.set(key, value.trim());
  }
  if (page !== undefined) {
    params.set("page", String(page));
    params.set("pageSize", "50");
  }
  return params;
}

export const missingDeliveryLabel = "La orden de fabricación no tiene fecha de entrega";
export const colorLabels: Record<string, string> = {
  BLACK: "Negro", RED: "Rojo", YELLOW: "Amarillo", GREEN: "Verde", CYAN: "Cian",
  "SIN DATO": "Sin dato", "SIN LIBERAR": "Sin liberar",
};

export function colorLabel(value: string) { return colorLabels[value] ?? value; }

export function colorTone(value: string) {
  return ({ BLACK: "black", RED: "red", YELLOW: "yellow", GREEN: "green", CYAN: "cyan" } as Record<string, string>)[value] ?? "neutral";
}
