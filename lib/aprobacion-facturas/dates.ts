// En Registro_Facturas las fechas son texto con formatos mezclados ("...Z", "...000Z" y "...-05:00"):
// siempre se convierten a fecha de Colombia antes de comparar o restar.
const colombiaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" });

export function colombiaDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : colombiaDay.format(date);
}

export function todayInColombia() {
  return colombiaDay.format(new Date());
}

export function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Días calendario entre dos fechas AAAA-MM-DD (DATEDIFF(..., DAY) del Power BI). Puede ser negativo.
export function daysBetween(from: string | null, to: string | null) {
  if (!from || !to) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Regla de la app: la fecha de hace 2 días hábiles (lunes a viernes, sin festivos).
export function twoBusinessDaysAgo(today: string) {
  const date = new Date(`${today}T00:00:00Z`);
  let count = 0;
  while (count < 2) {
    date.setUTCDate(date.getUTCDate() - 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return date.toISOString().slice(0, 10);
}
