"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";

// Exportación del informe de junta (revisión de la solicitante del 2026-12-14): el usuario marca qué gráficas
// quiere y baja un Excel con una hoja por gráfica, más una hoja con los filtros activos.
// Los datos salen de lo que ya está en pantalla; no hay otra consulta.

export type ExportFormat = "text" | "integer" | "money" | "percent";
export type ExportColumn = { header: string; format?: ExportFormat; width?: number };
export type ExportTable = { columns: ExportColumn[]; rows: Array<Array<string | number | null>> };
export type ExportItem = { id: string; label: string; build: () => ExportTable };

const numberFormats: Record<ExportFormat, string | undefined> = {
  text: undefined,
  integer: "#,##0",
  money: "$ #,##0",
  percent: "0.0%",
};

// Excel admite hasta 31 caracteres y no acepta : \ / ? * [ ] en el nombre de una hoja.
function sheetName(label: string, used: Set<string>) {
  const base = label.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Hoja";
  let name = base;
  for (let index = 2; used.has(name.toLowerCase()); index += 1) name = `${base.slice(0, 27)} (${index})`;
  used.add(name.toLowerCase());
  return name;
}

async function downloadWorkbook(fileName: string, filters: Array<[string, string]>, items: ExportItem[]) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Portal de indicadores Firplak";
  const used = new Set<string>();

  const filterSheet = workbook.addWorksheet(sheetName("Filtros", used));
  filterSheet.columns = [{ header: "Filtro", width: 28 }, { header: "Valor", width: 70 }];
  for (const [label, value] of filters) filterSheet.addRow([label, value]);
  filterSheet.addRow(["Exportado", new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" }).format(new Date())]);
  filterSheet.getRow(1).font = { bold: true };

  for (const item of items) {
    const table = item.build();
    const sheet = workbook.addWorksheet(sheetName(item.label, used));
    sheet.columns = table.columns.map((column) => ({ header: column.header, width: column.width ?? (column.format === "text" || !column.format ? 28 : 16) }));
    for (const row of table.rows) sheet.addRow(row.map((value) => value ?? ""));
    table.columns.forEach((column, index) => {
      const format = numberFormats[column.format ?? "text"];
      if (!format) return;
      const excelColumn = sheet.getColumn(index + 1);
      excelColumn.numFmt = format;
      excelColumn.alignment = { horizontal: "right" };
    });
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ExportMenu({ fileName, filters, items, disabled }: { fileName: string; filters: Array<[string, string]>; items: ExportItem[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  // Por defecto van todas las gráficas.
  const chosen = selected ?? new Set(items.map((item) => item.id));
  const allChosen = items.every((item) => chosen.has(item.id));

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const exportSelected = async () => {
    setBusy(true);
    setError("");
    try {
      await downloadWorkbook(fileName, filters, items.filter((item) => chosen.has(item.id)));
      setOpen(false);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "No fue posible generar el Excel.");
    } finally {
      setBusy(false);
    }
  };

  return <div className="junta-export" ref={rootRef}>
    <button className="billing-secondary-button" type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)} disabled={disabled}><Download size={15} /> Exportar</button>
    {open && <div className="junta-export-menu" role="dialog" aria-label="Elegir qué exportar">
      <p className="junta-export-title">Gráficas a exportar</p>
      <label className="junta-export-option junta-export-all"><input type="checkbox" checked={allChosen} onChange={() => setSelected(allChosen ? new Set() : new Set(items.map((item) => item.id)))} /> Todas</label>
      <div className="junta-export-list">{items.map((item) => <label key={item.id} className="junta-export-option"><input type="checkbox" checked={chosen.has(item.id)} onChange={() => toggle(item.id)} /> {item.label}</label>)}</div>
      <p className="junta-export-note">Excel con una hoja por gráfica y los filtros activos.</p>
      {error && <p className="junta-export-error" role="alert">{error}</p>}
      <button className="billing-primary-button" type="button" onClick={() => void exportSelected()} disabled={busy || chosen.size === 0}>{busy ? "Generando…" : `Descargar Excel (${chosen.size})`}</button>
    </div>}
  </div>;
}
