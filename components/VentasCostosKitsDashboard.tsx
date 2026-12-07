"use client";

import { Fragment, type FormEvent, useEffect, useState } from "react";
import { Boxes, ChevronDown, ChevronRight, RefreshCw, Search } from "lucide-react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import TablePager from "@/components/dashboard/TablePager";
import { readJsonPayload } from "@/lib/dashboard/fetch";
import type { KitPayload, KitRow } from "@/lib/ventas-costos-kits/types";
import styles from "./VentasCostosKitsDashboard.module.css";

type Filters = { from: string; to: string; invoice: string; search: string; kind: string; review: string };
const nav = [{ label: "MENÚ PRINCIPAL", items: [{ href: "/ventas-costos-kits", label: "Ventas y costos con kits", icon: Boxes }] }];
const amounts = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantities = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 6 });
const stamp = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const amount = (value: number | null) => value === null ? "—" : amounts.format(value);
const quantity = (value: number | null) => value === null ? "—" : quantities.format(value);

function initialFilters(): Filters {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(new Date());
  return { from: `${today.slice(0, 7)}-01`, to: today, invoice: "", search: "", kind: "todos", review: "todos" };
}

function RowDetail({ row }: { row: KitRow }) {
  const metadata = [
    ["Vendedor senior", row.senior], ["Vendedor junior", row.junior], ["Zona", row.zone], ["Territorio", row.territory],
    ["Grupo de cliente", row.customerGroup], ["Subgrupo de cliente", row.customerSubgroup],
    ["Punto de venta", [row.storeCode, row.store].filter(Boolean).join(" · ")], ["Centro de costos", row.costCenter],
    ["Grupo de artículo", row.itemGroup], ["Familia", row.family], ["Obra", row.project], ["Ciudad", row.city], ["Teléfono", row.phone],
    ["Descuento de línea", `${amount(row.discount)} %`], ["Moneda de la línea", row.currency || "Sin dato"],
    ["Costo unitario registrado", amount(row.unitCost)], ["Costo total del encabezado", amount(row.headerCost)],
    ["Costo total de componentes", amount(row.componentsCost)],
  ];
  return <div className={styles.detail}>
    <dl className={styles.metadata}>{metadata.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}</dl>
    {row.components.length > 0 && <>
      <h3>Componentes del kit</h3>
      <p>Valores originales de la factura. Se muestran como detalle y no se suman de nuevo a las tarjetas.</p>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label={`Componentes del kit ${row.code}`}>
        <table><thead><tr><th>Línea</th><th>Código / componente</th><th>Cantidad</th><th>Venta</th><th>Costo unitario</th><th>Costo total</th><th>Solo impuesto</th></tr></thead>
          <tbody>{row.components.map(c => <tr key={c.line}><td>{c.line + 1}</td><td><strong>{c.code}</strong><small>{c.description}</small></td><td>{quantity(c.quantity)}</td><td>{amount(c.sales)}</td><td>{amount(c.unitCost)}</td><td>{amount(c.cost)}</td><td>{c.taxOnly === "Y" ? "Sí" : "No"}</td></tr>)}</tbody>
        </table>
      </div>
    </>}
  </div>;
}

export default function VentasCostosKitsDashboard() {
  const [draft, setDraft] = useState<Filters>(initialFilters);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<KitPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ fechaDesde: filters.from, fechaHasta: filters.to, tipo: filters.kind, revision: filters.review, page: String(page), pageSize: "50" });
    if (filters.invoice) params.set("docNum", filters.invoice);
    if (filters.search) params.set("buscar", filters.search);
    setLoading(true); setError(""); setData(null); setExpanded({});
    void (async () => {
      try {
        const response = await fetch(`/api/ventas-costos-kits?${params}`, { cache: "no-store", signal: controller.signal });
        const payload = await readJsonPayload<KitPayload & { error?: string }>(response, "Ventas y costos con kits");
        if (!response.ok) throw new Error(payload.error || "No fue posible cargar el informe.");
        if (!Array.isArray(payload.rows) || !payload.summary || !payload.pagination) throw new Error("La respuesta del informe está incompleta.");
        if (!controller.signal.aborted) setData(payload);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "No fue posible consultar el informe.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [filters, page, refresh]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setPage(1); setFilters({ ...draft, search: draft.search.trim(), invoice: draft.invoice.trim() });
  }
  const change = (key: keyof Filters, value: string) => setDraft(current => ({ ...current, [key]: value }));
  const summary = data?.summary;
  return <DashboardShell navigation={nav} activeHref="/ventas-costos-kits" title="Ventas y costos con kits">
    <div className={styles.report} aria-busy={loading}>
      <header className={styles.heading}><div><h1>Ventas y costos con kits</h1><p>Precio y costo de cada kit en una sola fila, con sus componentes como detalle.</p></div>
        <button type="button" className={styles.secondary} disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} /> Actualizar</button>
      </header>
      <form className={styles.filters} onSubmit={submit}>
        <label>Desde<input type="date" value={draft.from} max={draft.to} required onChange={e => change("from", e.target.value)} /></label>
        <label>Hasta<input type="date" value={draft.to} min={draft.from} required onChange={e => change("to", e.target.value)} /></label>
        <label>Factura<input inputMode="numeric" pattern="[0-9]*" placeholder="Todas" value={draft.invoice} onChange={e => change("invoice", e.target.value)} /></label>
        <label>Artículos<select value={draft.kind} onChange={e => change("kind", e.target.value)}><option value="todos">Todos</option><option value="kits">Kits</option><option value="articulos">Artículos individuales</option></select></label>
        <label>Estado<select value={draft.review} onChange={e => change("review", e.target.value)}><option value="todos">Todos</option><option value="confirmados">Confirmados</option><option value="pendientes">Por revisar</option></select></label>
        <label className={styles.search}>Buscar<input maxLength={100} placeholder="Código, producto, cliente, vendedor, zona…" value={draft.search} onChange={e => change("search", e.target.value)} /></label>
        <button type="submit" className={styles.primary} disabled={loading}><Search size={16} /> Consultar</button>
        <p className={styles.filterHint}>Consulta hasta 31 días por rango.</p>
      </form>
      {error && <div className={styles.error} role="alert">{error}</div>}
      {loading && <p role="status">Consultando ventas y costos…</p>}
      {summary && <>
        {summary.pending > 0 && <p className={styles.warning} role="status">{quantity(summary.pending)} filas requieren revisión. Las tarjetas incluyen únicamente las {quantity(summary.total - summary.pending)} filas confirmadas.</p>}
        {summary.excludedByDimensions > 0 && <p className={styles.warning}>{quantity(summary.excludedByDimensions)} filas del periodo y factura seleccionados no cumplen los cruces de cliente, vendedor o territorio de la consulta original y quedaron excluidas.</p>}
        <section className={styles.metrics} aria-label="Totales de filas confirmadas">
          <article><span>Venta confirmada</span><strong>{amount(summary.sales)}</strong></article>
          <article><span>Costo confirmado</span><strong>{amount(summary.cost)}</strong></article>
          <article><span>Diferencia venta − costo</span><strong>{amount(summary.difference)}</strong></article>
          <article><span>Diferencia sobre venta</span><strong>{summary.percent === null ? "—" : `${amount(summary.percent)} %`}</strong></article>
        </section>
        <p className={styles.note}>Valores según la consulta SAP, sin impuestos ni ajustes adicionales por descuentos de cabecera u otros costos variables. El porcentaje se calcula sobre la venta confirmada.</p>
      </>}
      {data && <section className={styles.panel} aria-label="Detalle de ventas y costos">
        <div className={styles.panelHeading}><h2>Facturas y artículos</h2><span>{quantity(data.pagination.total)} filas · {quantity(data.summary.kits)} kits</span></div>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="Tabla de facturas y artículos">
          <table><thead><tr><th><span className={styles.srOnly}>Detalle</span></th><th>Factura / fecha</th><th>Cliente</th><th>Código / artículo</th><th>Cantidad</th><th>Venta</th><th>Costo</th><th>Diferencia</th><th>% sobre venta</th><th>Estado</th></tr></thead>
            <tbody>{data.rows.length === 0 ? <tr><td colSpan={10} className={styles.empty}>No hay filas para los filtros seleccionados.</td></tr> : data.rows.map(row => {
              const key = `${row.docEntry}:${row.line}`;
              const open = Boolean(expanded[key]);
              const detailId = `kit-detail-${row.docEntry}-${row.line}`;
              return <Fragment key={key}>
                <tr><td><button type="button" className={styles.expand} aria-expanded={open} aria-controls={detailId} aria-label={`${open ? "Cerrar" : "Ver"} detalle de ${row.code}, factura ${row.invoice}`} onClick={() => setExpanded(current => ({ ...current, [key]: !open }))}>{open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</button></td>
                  <td><strong>{row.invoice}</strong><small>{row.date} · Serie {row.series}</small></td><td><strong>{row.customerCode}</strong><small>{row.customer}</small></td>
                  <td><strong>{row.code} {row.isKit && <span className={styles.badge}>Kit</span>}</strong><small>{row.description}</small></td>
                  <td>{quantity(row.quantity)}</td><td>{amount(row.sales)}</td><td>{amount(row.cost)}{row.pending && row.cost !== null && <small>Por validar</small>}</td>
                  <td>{row.pending ? "—" : amount(row.difference)}</td><td>{row.pending || row.percent === null ? "—" : `${amount(row.percent)} %`}</td>
                  <td><span className={row.pending ? styles.pending : styles.confirmed}>{row.pending ? "Por revisar" : "Confirmado"}</span><small>{row.status.toLocaleLowerCase("es-CO")}</small></td>
                </tr>
                <tr id={detailId} hidden={!open}><td colSpan={10}>{open && <RowDetail row={row} />}</td></tr>
              </Fragment>;
            })}</tbody>
          </table>
        </div>
        <TablePager shown={data.rows.length} total={data.pagination.total} page={page} totalPages={data.pagination.totalPages} loading={loading} noun="filas" onPageChange={setPage} />
      </section>}
      {data && <p className={styles.updated}>Consultado el {stamp.format(new Date(data.updatedAt))} · Hora de Colombia</p>}
    </div>
  </DashboardShell>;
}
