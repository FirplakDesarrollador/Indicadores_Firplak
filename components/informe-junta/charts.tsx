"use client";

// Piezas de gráfica del informe de junta, según la sección 8 del manual de identidad web y la guía de visualización:
// un solo eje por gráfica, rótulos en tinta de texto (no en el color de la serie) y verde o rojo solo cuando el
// mensaje es el signo.
import { Bar, BarChart, Cell, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartColors, chartTooltipStyle } from "@/lib/brand";
import { formatCompactCurrency } from "@/lib/dashboard/format";

export const chartText = "#324354"; // --color-text
export const axisTick = { fill: chartColors.axis, fontSize: 12 };
// Ancho fijo del eje Y: la franja de abajo usa el mismo para quedar alineada mes a mes con la gráfica de arriba.
export const yAxisWidth = 84;
export const chartMargin = { top: 24, right: 8, left: 0, bottom: 0 };

type LabelProps = { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown };

// Holgura arriba de la barra más alta para que quepan los rótulos que suben para no montarse.
export const headroomDomain: [(min: number) => number, (max: number) => number] = [(min) => Math.min(min, 0), (max) => Math.max(max, 0) * 1.12];

// ---------------------------------------------------------------------------------------------------------------
// Rótulos de valor de toda la gráfica (revisión del 2026-12-22): horizontales, uno por barra o punto, acomodados
// juntos para que no se monten entre sí ni sobre otra barra. Cada rótulo prueba encima de su barra (o encima y
// debajo de su punto), corrido a un lado si es más ancho que la barra, y más arriba si choca. Si aun así no cabe,
// ese rótulo prueba el formato corto (sin decimal); los demás conservan el decimal. El que tampoco cabe así se omite
// y queda en el tooltip. Va dentro de la gráfica como <Customized component={<ChartLabels ... />} />.
type Box = { x1: number; y1: number; x2: number; y2: number };
type BarRect = { x?: number; y?: number; width?: number; height?: number; payload?: Record<string, unknown> };
type LinePoint = { x?: number | null; y?: number | null; payload?: Record<string, unknown> };
type GraphicalItem = { item?: { props?: { dataKey?: unknown; hide?: boolean } }; props?: { data?: BarRect[]; points?: LinePoint[] } };
type Anchor = { kind: "bar" | "line"; value: number; cx: number; top: number; bottom: number; left: number; right: number; own?: Box };

let measureContext: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, fontSize: number, fontWeight: number) {
  if (measureContext === undefined && typeof document !== "undefined") measureContext = document.createElement("canvas").getContext("2d");
  if (measureContext) {
    const family = typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily : "sans-serif";
    measureContext.font = `${fontWeight} ${fontSize}px ${family}`;
    return measureContext.measureText(text).width;
  }
  // Sin canvas (render en servidor): ancho medio de Montserrat.
  return text.length * fontSize * 0.62;
}

const overlaps = (a: Box, b: Box, pad = 1) => a.x1 < b.x2 + pad && b.x1 < a.x2 + pad && a.y1 < b.y2 + pad && b.y1 < a.y2 + pad;

type Placed = { text: string; x: number; y: number };

function layoutLabels(anchors: Anchor[], obstacles: Box[], formats: Array<(value: number) => string>, fontSize: number, fontWeight: number, bounds: { left: number; width: number; height: number }) {
  const lineHeight = fontSize + 3;
  const placedBoxes: Box[] = [];
  const placed: Placed[] = [];
  let failures = 0;
  const boxAt = (cx: number, baseline: number, width: number): Box => ({ x1: cx - width / 2, x2: cx + width / 2, y1: baseline - fontSize * 0.8, y2: baseline + fontSize * 0.22 });
  // Barras: primero las más bajas (son las que más se estorban con las vecinas altas). Puntos: primero los más altos.
  const order = [...anchors].sort((a, b) => (a.kind === "bar" && b.kind === "bar" ? b.top - a.top : a.top - b.top));
  for (const anchor of order) {
    let chosen: Placed | null = null;
    // Primero con decimal; si ese rótulo no cabe, el mismo sin decimal (solo ese rótulo).
    for (const format of formats) {
      const text = format(anchor.value);
      if (!text) break;
      const width = textWidth(text, fontSize, fontWeight);
      // Dentro del área de la gráfica: a la izquierda están los rótulos del eje Y.
      const clampX = (cx: number) => Math.min(Math.max(cx, bounds.left + width / 2 + 1), bounds.width - width / 2 - 1);
      const xs = anchor.kind === "bar" && width > anchor.right - anchor.left
        ? [anchor.cx, anchor.right - width / 2, anchor.left + width / 2]
        : [anchor.cx];
      const baselines: number[] = [];
      if (anchor.kind === "bar") {
        const negative = anchor.value < 0;
        for (let step = 0; step < 4; step++) baselines.push(negative ? anchor.bottom + fontSize + 2 + step * lineHeight : anchor.top - 5 - step * lineHeight);
      } else {
        for (let step = 0; step < 3; step++) baselines.push(anchor.top - 8 - step * lineHeight, anchor.top + fontSize + 6 + step * lineHeight);
      }
      for (const baseline of baselines) {
        for (const rawX of xs) {
          const x = clampX(rawX);
          const box = boxAt(x, baseline, width);
          if (box.y1 < 0 || box.y2 > bounds.height) continue;
          if (placedBoxes.some((other) => overlaps(box, other)) || obstacles.some((other) => other !== anchor.own && overlaps(box, other, 0))) continue;
          chosen = { text, x, y: baseline };
          placedBoxes.push(box);
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    // Si no cabe en ningún lado no se dibuja (queda en el tooltip): nunca se montan dos cifras.
    if (!chosen) { failures++; continue; }
    placed.push(chosen);
  }
  return { placed, failures };
}

export function ChartLabels({ labelFormat, compactFormat, labelKeys, labelFontSize = 11, labelWeight = 600, ...chart }: {
  labelFormat: (value: number) => string;
  // Formato corto (sin decimal) si con el normal algún rótulo no cabe.
  compactFormat?: (value: number) => string;
  // Series a rotular (dataKey); por defecto todas las visibles.
  labelKeys?: string[];
  labelFontSize?: number;
  labelWeight?: number;
} & Record<string, unknown>) {
  const items = (chart.formattedGraphicalItems ?? []) as GraphicalItem[];
  const width = Number(chart.width) || 0;
  const height = Number(chart.height) || 0;
  if (!items.length || !width) return null;
  const anchors: Anchor[] = [];
  const obstacles: Box[] = [];
  for (const entry of items) {
    const key = entry.item?.props?.dataKey;
    if (entry.item?.props?.hide || typeof key !== "string" || key.endsWith(trendSuffix)) continue;
    const labelled = !labelKeys || labelKeys.includes(key);
    for (const rect of entry.props?.data ?? []) {
      if (rect.x === undefined || rect.y === undefined || rect.width === undefined || rect.height === undefined) continue;
      const box = { x1: rect.x, x2: rect.x + rect.width, y1: Math.min(rect.y, rect.y + rect.height), y2: Math.max(rect.y, rect.y + rect.height) };
      if (box.y2 - box.y1 > 0) obstacles.push(box);
      const value = rect.payload?.[key];
      if (labelled && typeof value === "number" && value !== 0) anchors.push({ kind: "bar", value, cx: rect.x + rect.width / 2, top: box.y1, bottom: box.y2, left: box.x1, right: box.x2, own: box });
    }
    for (const point of entry.props?.points ?? []) {
      if (typeof point.x !== "number" || typeof point.y !== "number") continue;
      const dot = { x1: point.x - 4, x2: point.x + 4, y1: point.y - 4, y2: point.y + 4 };
      obstacles.push(dot);
      const value = point.payload?.[key];
      if (labelled && typeof value === "number" && value !== 0) anchors.push({ kind: "line", value, cx: point.x, top: point.y, bottom: point.y, left: point.x, right: point.x });
    }
  }
  const plotLeft = Number((chart.offset as { left?: number } | undefined)?.left) || 0;
  const result = layoutLabels(anchors, obstacles, compactFormat ? [labelFormat, compactFormat] : [labelFormat], labelFontSize, labelWeight, { left: plotLeft, width, height });
  return <g className="junta-chart-labels" pointerEvents="none">{result.placed.map((label, index) => <text key={index} x={label.x} y={label.y} textAnchor="middle" fontSize={labelFontSize} fontWeight={labelWeight} fill={chartText} stroke="#fff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{label.text}</text>)}</g>;
}

// Línea de tendencia (pedido de la solicitante, 2026-12-22): recta de mínimos cuadrados de cada serie sobre los
// periodos con dato, en el color de su serie, punteada y delgada. addTrends agrega la columna <serie>__tendencia a
// cada fila; trendLine devuelve el <Line> (va directo como hijo de la gráfica: Recharts no reconoce envoltorios).
export const trendSuffix = "__tendencia";
export function addTrends<Row extends object>(rows: Row[], keys: string[]): Array<Row & Record<string, number | null>> {
  const fits = keys.map((key) => {
    const points = rows.flatMap((row, index) => {
      const value = (row as Record<string, unknown>)[key];
      return typeof value === "number" && Number.isFinite(value) ? [[index, value] as const] : [];
    });
    if (points.length < 2) return null;
    const n = points.length;
    const sumX = points.reduce((sum, [x]) => sum + x, 0);
    const sumY = points.reduce((sum, [, y]) => sum + y, 0);
    const sumXX = points.reduce((sum, [x]) => sum + x * x, 0);
    const sumXY = points.reduce((sum, [x, y]) => sum + x * y, 0);
    const denominator = n * sumXX - sumX * sumX;
    if (!denominator) return null;
    const slope = (n * sumXY - sumX * sumY) / denominator;
    return { slope, intercept: (sumY - slope * sumX) / n };
  });
  return rows.map((row, index) => ({ ...row, ...Object.fromEntries(keys.map((key, position) => {
    const fit = fits[position];
    return [`${key}${trendSuffix}`, fit ? fit.intercept + fit.slope * index : null];
  })) }) as Row & Record<string, number | null>);
}
export function trendLine(key: string, name: string, color: string) {
  return <Line key={`${key}${trendSuffix}`} dataKey={`${key}${trendSuffix}`} name={`Tendencia ${name}`} stroke={color} strokeWidth={1.5} strokeDasharray="2 4" strokeLinecap="round" dot={false} activeDot={false} isAnimationActive={false} legendType="plainline" />;
}

// Formato corto de pesos: sin decimal en millones (desde 10 M; por debajo el decimal sí pesa).
export function compactMoney(value: number) {
  if (Math.abs(value) >= 10_000_000) return `${value < 0 ? "-" : ""}$${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(Math.abs(value) / 1_000_000)} M`;
  return formatCompactCurrency(value);
}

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

// Tarjetas pequeñas de promedio de cada gráfica (pedido de la solicitante, 2026-12-22): el promedio por periodo
// (mes, semana o día) de lo que muestra la gráfica, con los mismos filtros de fecha. Los vacíos (null) no cuentan;
// un mes sin venta sí cuenta como cero.
export function averageOf(rows: ReadonlyArray<object>, key: string): number | null {
  const values = rows.map((row) => (row as Record<string, unknown>)[key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function AverageCards({ caption, items }: { caption: string; items: Array<{ label: string; value: number | null; format: (value: number) => string; color?: string }> }) {
  if (!items.length) return null;
  return <div className="junta-avg" role="group" aria-label={caption}>
    <span className="junta-avg-caption">{caption}</span>
    <div className="junta-avg-row">{items.map((item) => <div key={item.label} className="junta-avg-card">
      <span className="junta-avg-label">{item.color && <i style={{ background: item.color }} />}{item.label}</span>
      <strong>{item.value === null ? "—" : item.format(item.value)}</strong>
    </div>)}</div>
  </div>;
}

const periodPlural = { mes: "meses", semana: "semanas", "día": "días" } as const;
export function averageCaption(count: number, unit: keyof typeof periodPlural = "mes") {
  return `Promedio por ${unit} · ${count} ${count === 1 ? unit : periodPlural[unit]}`;
}

// Promedio de cantidades (oportunidades, unidades): con un decimal, porque redondeado esconde la diferencia.
const averageCountFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
export const formatAverageCount = (value: number) => averageCountFormat.format(value);
