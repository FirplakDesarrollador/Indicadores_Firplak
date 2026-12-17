// Fecha hábil anterior a hoy (AAAA-MM-DD), como getPreviousBusinessDayISO de app/indicadores-productividad/page.tsx
// en la app de Manufactura: lunes -> viernes, domingo -> viernes, sábado -> viernes, martes a viernes -> ayer.
// Aquí se calcula en hora de Colombia para que el servidor (UTC) y el navegador den el mismo día.
export function fechaHabilAnteriorISO(ahora = Date.now()) {
  const date = new Date(ahora - 5 * 3600000);
  const dayOfWeek = date.getUTCDay();
  const dias = dayOfWeek === 1 ? 3 : dayOfWeek === 0 ? 2 : 1;
  date.setUTCDate(date.getUTCDate() - dias);
  return date.toISOString().slice(0, 10);
}
