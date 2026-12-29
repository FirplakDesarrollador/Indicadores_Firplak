// Copia de lib/escalaColor.ts de la app de Manufactura (commit a42d8b6). Ver llm-wiki/proyectos/indicadores-manufactura.md.
// Escala de color de Excel: rojo (el valor más bajo), amarillo (la mediana) y verde (el más alto). Para fondos con texto negro.
const ESCALA = [[241, 163, 155], [252, 233, 168], [154, 209, 163]];
/** Los colores del semáforo, para barras y columnas. */
export const ESCALA_BARRAS = [[209, 71, 71], [222, 184, 65], [89, 169, 106]];
export function escalaColor(valores: (number | null)[], colores = ESCALA): (n: number | null) => string | undefined {
    const o = valores.filter((x): x is number => x != null && isFinite(x)).sort((a, b) => a - b), min = o[0], max = o[o.length - 1];
    if (o.length < 2 || min === max) return () => undefined;
    const medio = (o[Math.floor((o.length - 1) / 2)] + o[Math.ceil((o.length - 1) / 2)]) / 2;
    return n => {
        if (n == null) return undefined;
        const t = n <= medio ? (medio === min ? 0 : (n - min) / (medio - min)) : 1 + (max === medio ? 1 : (n - medio) / (max - medio));
        const i = t >= 1 ? 1 : 0, f = Math.min(1, Math.max(0, t - i));
        return `rgb(${colores[i].map((c, k) => Math.round(c + (colores[i + 1][k] - c) * f)).join(', ')})`;
    };
}
