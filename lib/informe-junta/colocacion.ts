// Hoja 2 del informe de junta del canal propio: colocación desde el CRM (C1 a C3).
// Reglas: llm-wiki/proyectos/informe-junta-canal-propio.md (D1 a D4, hallazgos H1 a H7).
import { countRows, fetchAll } from "./supabase";
import { createRazonNormalizer, type RazonCatalogo } from "./razones";
import type { ColocacionPayload, ColocacionQuery, Medio, RazonPareto } from "./types";

const canal = "PROPIO";
const paretoLimit = 0.8;

type Fase = { id: number; nombre: string | null };
export type CanalVendedor = { vendedor_id: string; Tipo_Canal: string | null; created_at: string | null };
type Usuario = { id: string; full_name: string | null };
type Oportunidad = {
  owner_user_id: string | null;
  amount: number | string | null;
  fase_id: number;
  razon_perdida: string | null;
  fecha_cierre_estimada: string;
};

type Cierre = {
  anio: number;
  mes: number;
  semana: number;
  anioSemana: number;
  owner: string;
  medio: Medio;
  ganada: boolean;
  valor: number;
  razon: string;
};

// D2: el registro más reciente de cada asesor en CRM_Canales_Vendedores. Lo comparten C1 a C5.
export function medioByOwnerFrom(vendedores: CanalVendedor[]) {
  const medioByOwner = new Map<string, Medio>();
  const latestAt = new Map<string, string>();
  for (const row of vendedores) {
    if (row.Tipo_Canal !== "Fisico" && row.Tipo_Canal !== "Online") continue;
    const at = row.created_at ?? "";
    const previous = latestAt.get(row.vendedor_id);
    if (previous === undefined || at > previous) {
      latestAt.set(row.vendedor_id, at);
      medioByOwner.set(row.vendedor_id, row.Tipo_Canal);
    }
  }
  return medioByOwner;
}

export function bogotaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

// Semana ISO 8601, igual que las gráficas semanales del CRM (components/indicadores/reportes/weekUtils.ts).
// Devuelve también el año ISO: el 31 de diciembre puede ser la semana 1 del año siguiente.
export function isoWeekOf(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return { year: date.getUTCFullYear(), week: Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7) };
}

const monthKey = (anio: number, mes: number) => `${anio}-${String(mes).padStart(2, "0")}`;

// Cerrada = fase "Cerrada ganada" o "Cerrada perdida" del canal, activa o histórica; el estado no se usa.
function outcomeOf(nombre: string | null) {
  const name = (nombre ?? "").trim().toLowerCase();
  if (name === "cerrada ganada") return "ganada";
  if (name === "cerrada perdida") return "perdida";
  return null;
}

const notDeleted = "or(is_deleted.is.null,is_deleted.eq.false)";

export async function getColocacion(query: ColocacionQuery): Promise<ColocacionPayload> {
  const today = bogotaToday();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const anios = (query.anios.length ? query.anios : [currentYear - 1, currentYear]).filter((year) => year <= currentYear).sort((a, b) => a - b);
  if (!anios.length) anios.push(currentYear);

  const [fases, catalogo, vendedores, usuarios] = await Promise.all([
    fetchAll<Fase>("CRM_FasesOportunidad", `select=id,nombre&canal_id=eq.${canal}`),
    fetchAll<RazonCatalogo>("CRM_RazonesPerdida", "select=descripcion,is_active"),
    fetchAll<CanalVendedor>("CRM_Canales_Vendedores", `select=vendedor_id,Tipo_Canal,created_at&canal_id=eq.${canal}`),
    fetchAll<Usuario>("CRM_Usuarios", "select=id,full_name"),
  ]);

  const outcomeByFase = new Map<number, "ganada" | "perdida">();
  for (const fase of fases) {
    const outcome = outcomeOf(fase.nombre);
    if (outcome) outcomeByFase.set(fase.id, outcome);
  }
  const closedIds = Array.from(outcomeByFase.keys()).join(",");
  if (!closedIds) throw new Error("El CRM no tiene fases cerradas para el canal propio.");

  const medioByOwner = medioByOwnerFrom(vendedores);
  const nameById = new Map(usuarios.map((user) => [user.id, user.full_name?.trim() || "Sin nombre"]));

  // D1: mes de cierre = fecha_cierre_estimada. Fuera de rango o futura no cuenta (H4, H7).
  const from = `${anios[0]}-01-01`;
  const lastDay = `${anios[anios.length - 1]}-12-31`;
  const to = lastDay < today ? lastDay : today;
  const base = `fase_id=in.(${closedIds})&and=(${notDeleted})`;
  // Tabla por mes de creación: todas las del canal creadas en el periodo (abiertas o cerradas) (día de Colombia, UTC-5 sin horario de verano).
  const nextDay = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)) + 1)).toISOString().slice(0, 10);
  const [oportunidades, sinFechaCierre, primera, creadasCerradas] = await Promise.all([
    fetchAll<Oportunidad>("CRM_Oportunidades", `select=owner_user_id,amount,fase_id,razon_perdida,fecha_cierre_estimada&${base}&fecha_cierre_estimada=gte.${from}&fecha_cierre_estimada=lte.${to}`),
    countRows("CRM_Oportunidades", `fase_id=in.(${closedIds})&and=(${notDeleted},or(fecha_cierre_estimada.is.null,fecha_cierre_estimada.gt.${today}))`),
    fetchAll<{ fecha_cierre_estimada: string }>("CRM_Oportunidades", `select=fecha_cierre_estimada&${base}&fecha_cierre_estimada=gte.2015-01-01&order=fecha_cierre_estimada.asc&limit=1`),
    fetchAll<{ owner_user_id: string | null; fase_id: number; amount: number | null; created_at: string }>("CRM_Oportunidades", `select=owner_user_id,fase_id,amount,created_at&fase_id=in.(${fases.map((fase) => fase.id).join(",")})&and=(${notDeleted})&created_at=gte.${encodeURIComponent(`${from}T00:00:00-05:00`)}&created_at=lt.${encodeURIComponent(`${nextDay}T00:00:00-05:00`)}`),
  ]);

  const normalize = createRazonNormalizer(catalogo);
  const yearSet = new Set(anios);
  const cierres: Cierre[] = [];
  for (const row of oportunidades) {
    const [anio, mes, dia] = row.fecha_cierre_estimada.slice(0, 10).split("-").map(Number);
    if (!yearSet.has(anio)) continue;
    const ganada = outcomeByFase.get(row.fase_id) === "ganada";
    const owner = row.owner_user_id ?? "";
    const week = isoWeekOf(anio, mes, dia);
    cierres.push({
      anio,
      mes,
      semana: week.week,
      anioSemana: week.year,
      owner,
      medio: medioByOwner.get(owner) ?? "Otros",
      ganada,
      valor: Number(row.amount) || 0,
      razon: ganada ? "" : normalize(row.razon_perdida),
    });
  }

  // Opciones: todos los asesores del periodo, con su medio, para filtrar la lista en el navegador.
  const ownerOptions = new Map<string, Medio>();
  for (const cierre of cierres) ownerOptions.set(cierre.owner, cierre.medio);
  const asesoresOptions = Array.from(ownerOptions, ([id, medio]) => ({ id, nombre: id ? nameById.get(id) ?? "Sin nombre" : "Sin asesor", medio }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const meses = new Set(query.meses);
  const semanas = new Set(query.semanas);
  const asesores = new Set(query.asesores);
  const filtered = cierres.filter((cierre) =>
    (!meses.size || meses.has(cierre.mes))
    && (!semanas.size || semanas.has(cierre.semana))
    && (query.medio === "todos" || cierre.medio === query.medio)
    && (!asesores.size || asesores.has(cierre.owner)));

  // Meses del periodo: los elegidos de cada año, sin pasar del mes en curso.
  const monthKeys: string[] = [];
  for (const anio of anios) {
    for (let mes = 1; mes <= 12; mes += 1) {
      if (anio === currentYear && mes > currentMonth) break;
      if (!meses.size || meses.has(mes)) monthKeys.push(monthKey(anio, mes));
    }
  }

  let ganadas = 0;
  let valorGanado = 0;
  const byMonth = new Map(monthKeys.map((key) => [key, { ganadas: 0, perdidas: 0 }]));
  const razonTotals = new Map<string, number>();
  const razonByMonth = new Map<string, Map<string, number>>();
  const ticketCells = new Map<string, { ganadas: number; valor: number }>();
  const ownerCells = new Map<string, Map<string, { medio: Medio; ganadas: number; valor: number }>>();
  const weekCells = new Map<string, ColocacionPayload["ganadasPorSemana"][number]>();
  const emptyMedios = () => ({ Online: { ganadas: 0, valor: 0 }, Fisico: { ganadas: 0, valor: 0 }, Otros: { ganadas: 0, valor: 0 } });
  for (const cierre of filtered) {
    const key = monthKey(cierre.anio, cierre.mes);
    const month = byMonth.get(key);
    if (cierre.ganada) {
      ganadas += 1;
      valorGanado += cierre.valor;
      if (month) month.ganadas += 1;
      const cell = ticketCells.get(key) ?? { ganadas: 0, valor: 0 };
      cell.ganadas += 1;
      cell.valor += cierre.valor;
      ticketCells.set(key, cell);
      const owners = ownerCells.get(key) ?? new Map<string, { medio: Medio; ganadas: number; valor: number }>();
      const owner = owners.get(cierre.owner) ?? { medio: cierre.medio, ganadas: 0, valor: 0 };
      owner.ganadas += 1;
      owner.valor += cierre.valor;
      owners.set(cierre.owner, owner);
      ownerCells.set(key, owners);
      const weekKey = `${cierre.anioSemana}-${String(cierre.semana).padStart(2, "0")}`;
      const weekCell = weekCells.get(weekKey) ?? { anio: cierre.anioSemana, semana: cierre.semana, ganadas: 0, valor: 0, porMedio: emptyMedios() };
      weekCell.ganadas += 1;
      weekCell.valor += cierre.valor;
      weekCell.porMedio[cierre.medio].ganadas += 1;
      weekCell.porMedio[cierre.medio].valor += cierre.valor;
      weekCells.set(weekKey, weekCell);
    } else {
      if (month) month.perdidas += 1;
      razonTotals.set(cierre.razon, (razonTotals.get(cierre.razon) ?? 0) + 1);
      const perMonth = razonByMonth.get(key) ?? new Map<string, number>();
      perMonth.set(cierre.razon, (perMonth.get(cierre.razon) ?? 0) + 1);
      razonByMonth.set(key, perMonth);
    }
  }
  const perdidas = filtered.length - ganadas;

  const byCreation = new Map(monthKeys.map((key) => [key, { ingresadas: 0, valorIngresado: 0, ganadas: 0, valorGanado: 0, perdidas: 0 }]));
  for (const row of creadasCerradas) {
    const owner = row.owner_user_id ?? "";
    if (query.medio !== "todos" && (medioByOwner.get(owner) ?? "Otros") !== query.medio) continue;
    if (asesores.size && !asesores.has(owner)) continue;
    const day = new Date(new Date(row.created_at).getTime() - 5 * 3600000).toISOString().slice(0, 7);
    const cell = byCreation.get(day);
    if (!cell) continue;
    const amount = Number(row.amount) || 0;
    cell.ingresadas += 1;
    cell.valorIngresado += amount;
    const outcome = outcomeByFase.get(row.fase_id);
    if (outcome === "ganada") { cell.ganadas += 1; cell.valorGanado += amount; } else if (outcome === "perdida") cell.perdidas += 1;
  }

  // C1: Pareto de razones de las perdidas (D3).
  const pareto: RazonPareto[] = [];
  let acumulado = 0;
  for (const [razon, count] of Array.from(razonTotals).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))) {
    const participacion = perdidas ? count / perdidas : 0;
    acumulado += participacion;
    pareto.push({ razon, perdidas: count, participacion, acumulado: Math.min(acumulado, 1) });
  }
  const razonFilter = new Set(query.razones);
  const criterio = razonFilter.size ? "filtro" : "pareto";
  const enGrafica = criterio === "filtro"
    ? pareto.map((item) => item.razon).filter((razon) => razonFilter.has(razon))
    // Entran las razones hasta la que cruza el 80 % acumulado.
    : pareto.filter((item, index) => index === 0 || pareto[index - 1].acumulado < paretoLimit).map((item) => item.razon);
  const chartSet = new Set(enGrafica);

  const firstYear = primera[0] ? Number(primera[0].fecha_cierre_estimada.slice(0, 4)) : currentYear;
  const yearOptions: number[] = [];
  for (let year = currentYear; year >= firstYear; year -= 1) yearOptions.push(year);

  return {
    updatedAt: new Date().toISOString(),
    meses: monthKeys,
    summary: { ganadas, perdidas, valorGanado, ticketPromedio: ganadas ? valorGanado / ganadas : null, sinFechaCierre },
    razones: {
      pareto,
      enGrafica,
      criterio,
      porMes: monthKeys.map((mes) => {
        const perMonth = razonByMonth.get(mes) ?? new Map<string, number>();
        let otras = 0;
        for (const [razon, count] of perMonth) if (!chartSet.has(razon)) otras += count;
        return { mes, valores: enGrafica.map((razon) => perMonth.get(razon) ?? 0), otras };
      }),
    },
    ganadasPerdidas: monthKeys.map((mes) => ({ mes, ...byMonth.get(mes)!, valorGanado: ticketCells.get(mes)?.valor ?? 0 })),
    cerradasPorCreacion: monthKeys.map((mes) => ({ mes, ...byCreation.get(mes)! })),
    ganadasPorSemana: Array.from(weekCells.values()).sort((a, b) => a.anio - b.anio || a.semana - b.semana),
    asesoresPorMes: monthKeys.filter((mes) => ownerCells.has(mes)).map((mes) => {
      const asesoresMes = Array.from(ownerCells.get(mes)!, ([id, cell]) => ({ id, nombre: id ? nameById.get(id) ?? "Sin nombre" : "Sin asesor", ...cell }))
        .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre, "es"));
      return { mes, ganadas: asesoresMes.reduce((sum, item) => sum + item.ganadas, 0), valor: asesoresMes.reduce((sum, item) => sum + item.valor, 0), asesores: asesoresMes };
    }),
    ticket: {
      anios,
      porMes: Array.from({ length: 12 }, (_, index) => index + 1)
        .filter((mes) => !meses.size || meses.has(mes))
        .map((mes) => ({
          mes,
          valores: anios.map((anio) => {
            const cell = ticketCells.get(monthKey(anio, mes));
            return cell ? { ganadas: cell.ganadas, valor: cell.valor, ticket: cell.valor / cell.ganadas } : { ganadas: 0, valor: 0, ticket: null };
          }),
        })),
    },
    filterOptions: { anios: yearOptions, asesores: asesoresOptions, razones: pareto.map((item) => item.razon) },
  };
}
