type Props = {
  reports: Array<{ label: string; loadedAt?: string | null }>;
  loading: boolean;
  error?: boolean;
};

const colombiaDateTime = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "short",
  timeStyle: "medium",
});

function validDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export default function DataFreshnessStatus({ reports, loading, error = false }: Props) {
  const dates = reports.map(({ loadedAt }) => validDate(loadedAt));
  // Solo informar una hora común si todas las fuentes tienen una carga conocida.
  const loadedAt = dates.length && dates.every((date) => date !== null)
    ? new Date(Math.min(...dates.map((date) => date!.getTime())))
    : null;

  return <p className="billing-freshness" role="status" aria-live="polite" aria-atomic="true">
    {loading ? "Actualizando datos…" : error ? "No se pudo verificar la actualización de los datos" : loadedAt
      ? <>Datos actualizados: <time dateTime={loadedAt.toISOString()}>{colombiaDateTime.format(loadedAt)}</time> (Colombia)</>
      : "Hora de actualización de datos no disponible"}
  </p>;
}
