"use client";

// Piezas de gráfica del informe de junta, según la sección 8 del manual de identidad web y la guía de visualización:
// un solo eje por gráfica, rótulos en tinta de texto (no en el color de la serie) y verde o rojo solo cuando el
// mensaje es el signo.
import { Bar, BarChart, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartColors, chartTooltipStyle } from "@/lib/brand";

export const chartText = "#324354"; // --color-text
export const axisTick = { fill: chartColors.axis, fontSize: 12 };
// Ancho fijo del eje Y: la franja de abajo usa el mismo para quedar alineada mes a mes con la gráfica de arriba.
export const yAxisWidth = 84;
export const chartMargin = { top: 24, right: 8, left: 0, bottom: 0 };

type LabelProps = { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown };

// Rótulo encima de una barra en una sola línea (el LabelList de Recharts parte el texto al ancho de la barra).
// vertical: el texto sube girado 90°, para rotular dos barras por mes sin que se monten (F2 y ticket).
export function barValueLabel(format: (value: number) => string, vertical = false) {
  function BarValueLabel({ x, y, width, value }: LabelProps) {
    if (typeof value !== "number" || value === 0 || x === undefined || y === undefined) return null;
    const cx = Number(x) + Number(width ?? 0) / 2;
    if (vertical) return <text x={cx} y={Number(y) - 6} transform={`rotate(-90 ${cx} ${Number(y) - 6})`} textAnchor="start" dominantBaseline="central" fontSize={10} fontWeight={500} fill={chartText}>{format(value)}</text>;
    return <text x={cx} y={Number(y) - 6} textAnchor="middle" fontSize={11} fontWeight={500} fill={chartText}>{format(value)}</text>;
  }
  return BarValueLabel;
}

// Holgura arriba de la barra más alta para que quepan los rótulos verticales.
export const headroomDomain: [(min: number) => number, (max: number) => number] = [(min) => Math.min(min, 0), (max) => Math.max(max, 0) * 1.3];

// Franja de signo bajo una gráfica de barras: una barra por periodo, verde (--success) si el valor es favorable
// y roja (--danger) si no, con el rótulo en tinta de texto y el signo escrito (no depende solo del color).
export function SignStrip<Row extends Record<string, unknown>>({ rows, xKey, valueKey, labelKey, label, minWidth, baselineLabel, format }: {
  rows: Row[];
  xKey: string;
  // Valor graficado: positivo = favorable. Para el cumplimiento se grafica cumplimiento - 1.
  valueKey: string;
  // Valor que se escribe en el rótulo (por defecto el mismo).
  labelKey?: string;
  label: string;
  minWidth: number;
  baselineLabel: string;
  format: (value: number) => string;
}) {
  const textKey = labelKey ?? valueKey;
  const labelRows = rows.map((row) => ({ ...row, __label: row[textKey] }));
  // Encima de la barra si es favorable y debajo si no; el signo sale de valueKey y el texto de labelKey.
  function StripLabel({ x, y, width, height, index }: LabelProps & { index?: number }) {
    const row = index === undefined ? undefined : labelRows[index];
    const sign = row?.[valueKey];
    const text = row?.__label;
    if (typeof sign !== "number" || typeof text !== "number" || x === undefined || y === undefined) return null;
    const top = Math.min(Number(y), Number(y) + Number(height ?? 0));
    const bottom = Math.max(Number(y), Number(y) + Number(height ?? 0));
    return <text x={Number(x) + Number(width ?? 0) / 2} y={sign >= 0 ? top - 6 : bottom + 13} textAnchor="middle" fontSize={11} fontWeight={600} fill={chartText}>{format(text)}</text>;
  }
  return <div className="junta-chart-scroll junta-strip-scroll"><div className="junta-strip" style={{ minWidth }} role="img" aria-label={label}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={labelRows} margin={{ top: 20, right: chartMargin.right, left: 0, bottom: 16 }} barCategoryGap="38%">
        <XAxis dataKey={xKey} hide />
        <YAxis width={yAxisWidth} tick={false} axisLine={false} tickLine={false} domain={[(min: number) => Math.min(min, 0) * 1.35, (max: number) => Math.max(max, 0) * 1.35]} label={{ value: baselineLabel, position: "insideLeft", fill: chartColors.axis, fontSize: 11, dx: 4 }} />
        <Tooltip cursor={{ fill: "rgb(50 67 84 / .04)" }} contentStyle={chartTooltipStyle} formatter={(_value: number, _name: string, item: { payload?: Record<string, unknown> }) => {
          const shown = item.payload?.__label;
          return [typeof shown === "number" ? format(shown) : "sin base", label];
        }} />
        <ReferenceLine y={0} stroke={chartColors.axis} strokeWidth={1} />
        <Bar dataKey={valueKey} name={label} radius={[3, 3, 3, 3]} isAnimationActive={false} maxBarSize={28}>
          {labelRows.map((row, index) => {
            const value = row[valueKey];
            return <Cell key={index} fill={typeof value === "number" && value < 0 ? chartColors.danger : chartColors.success} />;
          })}
          <LabelList dataKey="__label" content={(props: LabelProps & { index?: number }) => <StripLabel {...props} />} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  </div></div>;
}
