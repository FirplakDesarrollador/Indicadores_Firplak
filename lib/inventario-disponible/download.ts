import type { InventorySheet } from "./types";

export const roomTypeLabels: Record<string, string> = {
  Disponible: "Sala disponible",
  Exhibicion: "Sala exhibición",
};

// en-CA entrega AAAA-MM-DD. La fecha del archivo es el día en Colombia, no la del servidor en UTC.
export function bogotaDateStamp(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function inventoryExportFileName(sheet: InventorySheet, date = new Date()) {
  const tab = sheet === "SALA" ? "salas" : "pt-01";
  return `inventario-disponible-${tab}-${bogotaDateStamp(date)}.xlsx`;
}

export function inventoryWorksheetName(sheet: InventorySheet) {
  return sheet === "SALA" ? "Salas" : "Inventario PT-01";
}
