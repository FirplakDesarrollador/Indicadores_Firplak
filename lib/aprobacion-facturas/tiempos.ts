// Resumen operativo: réplica de la página "Resumen Operativo" de la app de Contabilidad
// (src/app/api/dashboard-stats/route.ts y src/app/api/dashboard-history/route.ts de la app), con sus mismas reglas.
import { todayInColombia, twoBusinessDaysAgo } from "@/lib/aprobacion-facturas/dates";
import { countRows, fetchAll } from "@/lib/aprobacion-facturas/supabase";
import type { HistoryDay, HistoryModule, OperationalModule, OperationalModuleName, OperationalPayload, TypistCount } from "@/lib/aprobacion-facturas/types";

type ModuleRule = {
  modulo: OperationalModuleName;
  table: string;
  responsible: string;
  created: string;
  pending: string; // filtro de "por aprobar"
  toProcess: string; // filtro de "por procesar"
};

// Mismos filtros que la app, módulo por módulo.
const modules: ModuleRule[] = [
  {
    modulo: "Aprobación de facturas",
    table: "Registro_Facturas",
    responsible: "Responsable_de_Autorizar",
    created: "Creado",
    pending: "Aprobacion_Doliente=eq.Por%20Aprobar",
    toProcess: "Aprobacion_Doliente=eq.Aprobado&Gestion_Contabilidad=ilike.*POR%20PROCESAR*&FechaProcesado=is.null",
  },
  {
    modulo: "Aprobación de documentos",
    table: "Documento_Soporte",
    responsible: "responsable_nombre",
    created: "fecha_creacion",
    pending: "aprobacion_doliente=in.(%22Por%20Aprobar%22,%22Pendiente%22)",
    toProcess: "aprobacion_doliente=eq.Aprobado&gestion_contabilidad=ilike.*POR%20PROCESAR*",
  },
  {
    modulo: "Radicados de importación",
    table: "Radicados_de_importacion",
    responsible: "Responsable_de_Autorizar",
    created: "Created",
    pending: "Aprobacion_Doliente=in.(%22Por%20Aprobar%22,%22Pendiente%22)",
    toProcess: "Aprobacion_Doliente=eq.Aprobado&Gestion_Contabilidad=ilike.*POR%20PROCESAR*",
  },
  {
    modulo: "Facturas Viventta",
    table: "Facturas_Viventta",
    responsible: "Responsable_de_Autorizar",
    created: "Creado",
    pending: "Aprobacion_Doliente=not.in.(%22Aprobado%22,%22Rechazado%22)",
    toProcess: "Aprobacion_Doliente=eq.Aprobado&Gestion_Contabilidad=ilike.*POR%20PROCESAR*",
  },
];

// Columnas de digitadas del historial y su etiqueta en la app.
const typists = [
  { column: "procesadas_mateo", nombre: "Mateo" },
  { column: "procesadas_duvan", nombre: "Duvan" },
  { column: "procesadas_jesus", nombre: "Jesus" },
] as const;

type HistoryRow = {
  fecha: string;
  modulo: string;
  por_aprobar: number;
  por_procesar: number;
  radicadas: number | null;
  radicadas_acumuladas: number | null;
  por_aprobar_vencidas: number | null;
  procesadas_mateo: number | null;
  procesadas_duvan: number | null;
  procesadas_jesus: number | null;
};

const historyColumns = "fecha,modulo,por_aprobar,por_procesar,radicadas,radicadas_acumuladas,por_aprobar_vencidas,procesadas_mateo,procesadas_duvan,procesadas_jesus";

async function moduleStats(rule: ModuleRule, overdueLimit: string): Promise<OperationalModule> {
  const overdue = `${rule.pending}&${rule.created}=lte.${overdueLimit}`;
  const [porAprobar, porProcesar, vencidas] = await Promise.all([
    countRows(rule.table, rule.pending),
    countRows(rule.table, rule.toProcess),
    countRows(rule.table, overdue),
  ]);
  return { modulo: rule.modulo, porAprobar, porProcesar, vencidas };
}

// Por aprobar de los cuatro módulos por responsable; "Sin Asignar" si no tiene (como la app).
async function pendingByPerson(overdueLimit: string) {
  const people = new Map<string, { porAprobar: number; vencidas: number }>();
  const lists = await Promise.all(modules.map((rule) =>
    fetchAll<Record<string, string | null>>(rule.table, `select=${rule.responsible},${rule.created}&${rule.pending}`)
      .then((rows) => rows.map((row) => ({ name: row[rule.responsible], created: row[rule.created] })))));
  for (const row of lists.flat()) {
    const text = row.name ? String(row.name).trim() : "";
    const name = !text || text === "null" ? "Sin Asignar" : text;
    const current = people.get(name) ?? { porAprobar: 0, vencidas: 0 };
    current.porAprobar += 1;
    // La app compara el texto de la fecha con la fecha límite.
    if (row.created && row.created <= overdueLimit) current.vencidas += 1;
    people.set(name, current);
  }
  return Array.from(people, ([responsable, value]) => ({ responsable, ...value }))
    .sort((a, b) => b.porAprobar - a.porAprobar || a.responsable.localeCompare(b.responsable, "es"));
}

function monthBounds(anio: number, mes: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  const first = `${anio}-${pad(mes)}-01`;
  const last = `${anio}-${pad(mes)}-${pad(new Date(Date.UTC(anio, mes, 0)).getUTCDate())}`;
  const prevYear = mes === 1 ? anio - 1 : anio;
  const prevMonth = mes === 1 ? 12 : mes - 1;
  return { first, last, prevFirst: `${prevYear}-${pad(prevMonth)}-01` };
}

const typistCounts = (row: HistoryRow): TypistCount[] => typists.map(({ column, nombre }) => ({ nombre, digitadas: row[column] ?? 0 }));

// Historial del mes desde Historial_Metricas_Diarias (lo llena el cron de la app a las 23:50 de Colombia).
async function history(anio: number, mes: number): Promise<HistoryDay[]> {
  const { first, last, prevFirst } = monthBounds(anio, mes);
  const [prevRows, rows] = await Promise.all([
    fetchAll<HistoryRow>("Historial_Metricas_Diarias", `select=${historyColumns}&fecha=gte.${prevFirst}&fecha=lt.${first}&order=fecha.desc&limit=4`),
    fetchAll<HistoryRow>("Historial_Metricas_Diarias", `select=${historyColumns}&fecha=gte.${first}&fecha=lte.${last}&order=fecha.asc`),
  ]);

  // "Gestionadas" del día: por aprobar del día anterior + nuevas − por aprobar de hoy (mínimo 0). El día 1 usa el último día del mes anterior.
  const lastPending = new Map<string, number>();
  if (prevRows.length) {
    const lastDay = prevRows[0].fecha;
    for (const row of prevRows) if (row.fecha === lastDay) lastPending.set(row.modulo, row.por_aprobar);
  }
  const managedMonth = new Map<string, number>();
  const typedMonth = new Map<string, number>();
  const days = new Map<string, HistoryDay>();

  for (const row of rows) {
    const previous = lastPending.get(row.modulo);
    const managed = previous === undefined ? 0 : Math.max(0, previous + (row.radicadas ?? 0) - row.por_aprobar);
    lastPending.set(row.modulo, row.por_aprobar);
    managedMonth.set(row.modulo, (managedMonth.get(row.modulo) ?? 0) + managed);
    const counts = typistCounts(row);
    const typedToday = counts.reduce((sum, item) => sum + item.digitadas, 0);
    typedMonth.set(row.modulo, (typedMonth.get(row.modulo) ?? 0) + typedToday);

    const entry: HistoryModule = {
      modulo: row.modulo,
      nuevas: row.radicadas ?? 0,
      nuevasMes: row.radicadas_acumuladas ?? 0,
      gestionadas: managed,
      gestionadasMes: managedMonth.get(row.modulo) ?? 0,
      porAprobar: row.por_aprobar,
      vencidas: row.por_aprobar_vencidas ?? 0,
      porProcesar: row.por_procesar,
      digitadasMes: typedMonth.get(row.modulo) ?? 0,
      digitadores: counts,
    };

    const day = days.get(row.fecha) ?? {
      fecha: row.fecha, nuevas: 0, nuevasMes: 0, gestionadas: 0, gestionadasMes: 0, porAprobar: 0, vencidas: 0,
      porProcesar: 0, digitadas: 0, digitadasMes: 0, digitadores: typists.map(({ nombre }) => ({ nombre, digitadas: 0 })), modulos: [],
    };
    day.nuevas += entry.nuevas;
    day.nuevasMes += entry.nuevasMes;
    day.gestionadas += entry.gestionadas;
    day.gestionadasMes += entry.gestionadasMes;
    day.porAprobar += entry.porAprobar;
    day.vencidas += entry.vencidas;
    day.porProcesar += entry.porProcesar;
    day.digitadas += typedToday;
    day.digitadasMes += entry.digitadasMes;
    counts.forEach((item, index) => { day.digitadores[index].digitadas += item.digitadas; });
    day.modulos.push(entry);
    days.set(row.fecha, day);
  }

  return Array.from(days.values()).sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export async function getOperationalSummary(anio: number, mes: number): Promise<OperationalPayload> {
  const overdueLimit = twoBusinessDaysAgo(todayInColombia());
  const [stats, porPersona, historial] = await Promise.all([
    Promise.all(modules.map((rule) => moduleStats(rule, overdueLimit))),
    pendingByPerson(overdueLimit),
    history(anio, mes),
  ]);
  return {
    modulos: stats,
    totales: {
      porAprobar: stats.reduce((sum, item) => sum + item.porAprobar, 0),
      porProcesar: stats.reduce((sum, item) => sum + item.porProcesar, 0),
      vencidas: stats.reduce((sum, item) => sum + item.vencidas, 0),
    },
    porPersona,
    historial,
    periodo: { anio, mes },
    source: "supabase",
    updatedAt: new Date().toISOString(),
  };
}
