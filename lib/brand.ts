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

// Series categóricas (razones de cierre en el informe de junta), de los tokens navy, sage y de estado.
// Se usan en este orden; lo que no alcanza va agrupado en "otras" con --sage-300.
export const chartSeriesColors = ["#324354", "#7B8E90", "#8A6420", "#3D6E55", "#1F2B37", "#9E4335", "#5A6B6D", "#46555A", "#5F6B73"];
export const chartOtherColor = "#B4C1C2";

export const chartTooltipStyle = {
  background: "#FFFFFF",
  border: "1px solid #E3E7EB",
  borderRadius: 8,
  boxShadow: "0 8px 24px rgb(50 67 84 / .08)",
  color: "#324354",
  fontFamily: "inherit",
  fontSize: 13,
};
