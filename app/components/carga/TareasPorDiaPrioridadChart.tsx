"use client";

import React, { useMemo, useState } from "react";
import { Calendar, ShieldAlert } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { TaskRow, theme } from "./types";

type PriorityKey = "urgente" | "importante" | "media" | "baja" | "sinPrioridad";

interface PriorityDayPoint {
  key: string;
  dateKey?: string;
  label: string;
  fullLabel: string;
  isOverdue: boolean;
  urgente: number;
  importante: number;
  media: number;
  baja: number;
  sinPrioridad: number;
  total: number;
}

interface TareasPorDiaPrioridadChartProps {
  tasks: TaskRow[];
  fechaCorte: string;
  hasScopeFilter: boolean;
  onSelectBar?: (type: "atrasadas" | "fecha", dateKey?: string) => void;
}

const PRIORITY_META: Array<{ key: PriorityKey; label: string; color: string }> = [
  { key: "urgente", label: "Urgente", color: theme.red },
  { key: "importante", label: "Importante", color: "#f59e0b" },
  { key: "media", label: "Media", color: theme.teal },
  { key: "baja", label: "Baja", color: theme.lightText },
  { key: "sinPrioridad", label: "Sin prioridad", color: "#cbd5e1" },
];

/**
 * Clasifica el valor numérico de prioridad de Microsoft Planner (0-10):
 * 0-1: Urgente, 2-4: Importante, 5-7: Media, 8-10: Baja.
 */
function classifyPriority(priority?: number | null): PriorityKey {
  if (priority === null || priority === undefined || Number.isNaN(priority)) {
    return "sinPrioridad";
  }
  if (priority <= 1) return "urgente";
  if (priority <= 4) return "importante";
  if (priority <= 7) return "media";
  return "baja";
}

function parseIsoDateKey(dateStr?: string): string | null {
  if (!dateStr) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr);
  return match ? match[1] : null;
}

function addDaysUtc(baseDateKey: string, offsetDays: number): string {
  const [y, m, d] = baseDateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatDateLabel(dateKey: string, includeWeekday: boolean): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt
    .toLocaleDateString("es-CO", {
      timeZone: "UTC",
      ...(includeWeekday ? { weekday: "short" } : {}),
      day: "2-digit",
      month: "short",
    })
    .replace(" de ", " ")
    .replace(".", "");
}

function createEmptyPoint(key: string, label: string, fullLabel: string, isOverdue: boolean, dateKey?: string): PriorityDayPoint {
  return {
    key,
    dateKey,
    label,
    fullLabel,
    isOverdue,
    urgente: 0,
    importante: 0,
    media: 0,
    baja: 0,
    sinPrioridad: 0,
    total: 0,
  };
}

export default function TareasPorDiaPrioridadChart({
  tasks,
  fechaCorte,
  hasScopeFilter,
  onSelectBar,
}: TareasPorDiaPrioridadChartProps) {
  const [horizonDays, setHorizonDays] = useState<15 | 30 | 60>(30);

  const { chartData, hasSinPrioridad, beyondHorizonCount, noDateCount, totalEvaluated } = useMemo(() => {
    const baseDate =
      parseIsoDateKey(fechaCorte) ||
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Bogota",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

    const overdueBucket = createEmptyPoint(
      "atrasadas",
      "Atrasadas",
      "Atrasadas (acumuladas al corte)",
      true
    );

    const dayBuckets: Record<string, PriorityDayPoint> = {};
    const orderedKeys: string[] = [];

    for (let i = 0; i < horizonDays; i++) {
      const dateKey = addDaysUtc(baseDate, i);
      const shortLabel = i === 0 ? "Hoy" : formatDateLabel(dateKey, false);
      const longLabel = i === 0 ? `Hoy (${formatDateLabel(dateKey, true)})` : formatDateLabel(dateKey, true);
      dayBuckets[dateKey] = createEmptyPoint(dateKey, shortLabel, longLabel, false, dateKey);
      orderedKeys.push(dateKey);
    }

    const lastDateKey = orderedKeys[orderedKeys.length - 1];
    let sinPrioCount = 0;
    let beyondCount = 0;
    let noDueCount = 0;

    for (const task of tasks) {
      const prio = classifyPriority(task.priority);
      const dueKey = parseIsoDateKey(task.fecha_entrega);
      const isOverdue = Boolean(task.es_atrasado || (dueKey && dueKey < baseDate));

      if (isOverdue) {
        overdueBucket[prio] += 1;
        overdueBucket.total += 1;
        if (prio === "sinPrioridad") sinPrioCount += 1;
        continue;
      }

      if (!dueKey) {
        noDueCount += 1;
        continue;
      }

      if (dueKey > lastDateKey) {
        beyondCount += 1;
        continue;
      }

      const target = dayBuckets[dueKey];
      if (target) {
        target[prio] += 1;
        target.total += 1;
        if (prio === "sinPrioridad") sinPrioCount += 1;
      }
    }

    const points = [overdueBucket, ...orderedKeys.map((k) => dayBuckets[k])];
    return {
      chartData: points,
      hasSinPrioridad: sinPrioCount > 0,
      beyondHorizonCount: beyondCount,
      noDateCount: noDueCount,
      totalEvaluated: tasks.length,
    };
  }, [tasks, fechaCorte, horizonDays]);

  const activeSeries = useMemo(
    () => PRIORITY_META.filter((p) => p.key !== "sinPrioridad" || hasSinPrioridad),
    [hasSinPrioridad]
  );

  return (
    <div
      style={{
        background: theme.white,
        borderRadius: "14px",
        padding: "22px",
        border: `1px solid ${theme.border}`,
        boxShadow: theme.shadowSm,
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Calendar size={18} style={{ color: theme.teal }} />
            <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: theme.ink }}>
              Carga Diaria por Prioridad (Atrasadas Acumuladas + Próximos Días)
            </h3>
            <span
              style={{
                fontSize: "10px",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "10px",
                background: theme.tealBg,
                color: theme.tealDark,
                border: `1px solid #99f6e4`,
              }}
            >
              {hasScopeFilter ? "Vista filtrada" : "Toda la organización"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "12px", color: theme.subtle }}>
            Cantidad de tareas acumuladas en atraso más vencimientos diarios segmentados por prioridad.{" "}
            <strong style={{ color: theme.inkMuted }}>
              No se ve afectado por el filtro &quot;Fecha Vencimiento de Tareas&quot;.
            </strong>
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: theme.subtle }}>
            <span
              style={{
                padding: "3px 8px",
                borderRadius: "8px",
                background: theme.canvas,
                border: `1px solid ${theme.border}`,
              }}
              title="Tareas con fecha posterior al horizonte visible"
            >
              &gt; {horizonDays}d: <strong style={{ color: theme.ink }}>{beyondHorizonCount.toLocaleString()}</strong>
            </span>
            <span
              style={{
                padding: "3px 8px",
                borderRadius: "8px",
                background: theme.canvas,
                border: `1px solid ${theme.border}`,
              }}
              title="Tareas abiertas sin fecha de entrega definida"
            >
              Sin fecha: <strong style={{ color: theme.ink }}>{noDateCount.toLocaleString()}</strong>
            </span>
          </div>

          <div
            style={{
              display: "inline-flex",
              background: theme.canvas,
              padding: "3px",
              borderRadius: "8px",
              border: `1px solid ${theme.border}`,
              gap: "3px",
            }}
          >
            {([15, 30, 60] as const).map((days) => {
              const isActive = horizonDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setHorizonDays(days)}
                  style={{
                    padding: "5px 10px",
                    fontSize: "11px",
                    fontWeight: isActive ? 700 : 500,
                    border: "none",
                    borderRadius: "6px",
                    background: isActive ? theme.white : "transparent",
                    color: isActive ? theme.tealDark : theme.inkMuted,
                    boxShadow: isActive ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                    cursor: "pointer",
                  }}
                >
                  {days} días
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {totalEvaluated === 0 ? (
        <div
          style={{
            height: "300px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            color: theme.subtle,
            gap: "8px",
            fontSize: "13px",
          }}
        >
          <ShieldAlert size={24} style={{ color: theme.lightText }} />
          <span>No hay tareas que coincidan con los filtros de área, persona o plan seleccionados.</span>
        </div>
      ) : (
        <div style={{ height: "340px", width: "100%", marginTop: "4px" }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 16, right: 16, left: -10, bottom: 42 }}
              onClick={(state) => {
                if (!onSelectBar || !state?.activePayload?.length) return;
                const point = state.activePayload[0].payload as PriorityDayPoint;
                if (point.isOverdue) onSelectBar("atrasadas");
                else if (point.dateKey) onSelectBar("fecha", point.dateKey);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.borderLight} />
              <XAxis
                dataKey="label"
                stroke={theme.subtle}
                fontSize={11}
                interval={horizonDays > 30 ? 1 : 0}
                angle={-35}
                textAnchor="end"
                tick={{ fill: theme.inkMuted }}
              />
              <YAxis
                stroke={theme.subtle}
                fontSize={11}
                tick={{ fill: theme.inkMuted }}
                allowDecimals={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as PriorityDayPoint;
                  return (
                    <div
                      style={{
                        background: theme.ink,
                        color: theme.white,
                        padding: "10px 14px",
                        borderRadius: "8px",
                        fontSize: "12px",
                        boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
                        minWidth: "190px",
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: "6px", fontSize: "13px" }}>
                        {point.fullLabel}
                      </div>
                      {activeSeries.map((prio) => {
                        const count = point[prio.key];
                        const pct = point.total > 0 ? Math.round((count / point.total) * 100) : 0;
                        return (
                          <div
                            key={prio.key}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "16px",
                              marginBottom: "3px",
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <span
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "50%",
                                  background: prio.color,
                                  display: "inline-block",
                                }}
                              />
                              {prio.label}:
                            </span>
                            <strong>
                              {count} ({pct}%)
                            </strong>
                          </div>
                        );
                      })}
                      <div
                        style={{
                          marginTop: "6px",
                          paddingTop: "6px",
                          borderTop: "1px solid rgba(255,255,255,0.15)",
                          display: "flex",
                          justifyContent: "space-between",
                          fontWeight: 700,
                        }}
                      >
                        <span>Total tareas:</span>
                        <span>{point.total.toLocaleString()}</span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend verticalAlign="top" align="right" height={34} iconType="circle" />
              {activeSeries.map((prio, idx) => (
                <Bar
                  key={prio.key}
                  dataKey={prio.key}
                  name={prio.label}
                  stackId="prioridad"
                  fill={prio.color}
                  radius={idx === activeSeries.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                  style={{ cursor: onSelectBar ? "pointer" : "default" }}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
