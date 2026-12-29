// Réplica de los tokens de docs/manual-identidad-web.md para librerías que no leen variables CSS (Recharts).
export const chartColors = {
  primary: "#324354",
  secondary: "#7B8E90",
  // Entregas en la gráfica de acumulados: ocre (--warning) para diferenciarlas del navy de ventas.
  delivery: "#8A6420",
  // Líneas de referencia que piden atención (meta del 98 % y Pareto del 80 % en liberación): --danger.
  danger: "#9E4335",
  // Variación positiva en el informe de junta: --success.
  success: "#3D6E55",
  grid: "#E3E7EB",
  axis: "#5F6B73",
  surface: "#FFFFFF",
};

// Orden de series del manual (docs/manual-identidad-web.md, sección 8): navy, sage, navy al 45 % y sage al 45 %
// sobre blanco. Máximo 5 series: la quinta es "Otros" en --gray-200. Los colores de estado no se usan como series.
export const chartSeriesColors = ["#324354", "#7B8E90", "#A3AAB2", "#C4CCCD"];
export const chartOtherColor = "#E3E7EB";
// Las líneas se distinguen también por el trazo, porque la paleta corporativa es casi gris.
export const chartSeriesDashes = ["", "6 4", "2 3", "10 4 2 4"];
// Barras apiladas (C1 de colocación): los mismos tonos corporativos alternando oscuro y claro, para que dos tramos
// vecinos no se confundan (revisión del 2026-12-16). Validado: ΔE mínimo entre vecinos 19 (antes 8,7).
// El quinto tramo («Otras») sigue en --gray-200. Rótulos en blanco sobre los oscuros (posiciones pares).
export const chartStackColors = ["#324354", "#B4C1C2", "#5A6B6D", "#A3AAB2"];
// Salas de F8 del informe de junta (pedido de la solicitante, 2026-12-22: «más color sin salir de lo corporativo»):
// navy de marca, ocre y verde azulado apagados, y gris claro para «Sin sala». Validado con validate_palette.js: ΔE
// normal mínimo 19,3 y daltonismo 11,4 entre vecinas. El navy no pasa el piso de croma (es el de la marca) y el gris
// queda bajo 3:1 sobre blanco: lleva valor en cada punto y la tabla debajo.
export const chartRoomColors = ["#324354", "#C08A3E", "#2F8A84", "#B9C0C8"];
// Paleta con color para gráficas de líneas con varias series de identidad (F6 y picos por asesor del informe de junta,
// 2026-12-22): navy, ocre, verde azulado, terracota, azul y gris claro, en ese orden fijo. Validada con
// validate_palette.js: ΔE normal mínimo 17,6 y daltonismo 9,0 entre vecinas. La terracota no es el --danger.
export const chartCategoricalColors = ["#324354", "#C08A3E", "#2F8A84", "#A35F45", "#5B84B8", "#B9C0C8"];
// Texto de rótulos sobre series claras (navy 45 %, sage 45 %, gray-200) y sobre series oscuras.
export const chartLabelInk = { onLight: "#1F2B37", onDark: "#FFFFFF" };

export const chartTooltipStyle = {
  background: "#FFFFFF",
  border: "1px solid #E3E7EB",
  borderRadius: 8,
  boxShadow: "0 8px 24px rgb(50 67 84 / .08)",
  color: "#324354",
  fontFamily: "inherit",
  fontSize: 13,
};
