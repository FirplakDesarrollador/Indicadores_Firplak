import ExcelJS from "exceljs";
import { inventoryWorksheetName, roomTypeLabels } from "./download";
import type { InventoryRow, InventorySheet } from "./types";

const textFormat = "@";
const quantityFormat = "#,##0.00";

// Libro con el detalle ya filtrado y ordenado. El token de la API no entra en este archivo.
export async function buildInventoryWorkbook(sheet: InventorySheet, rows: InventoryRow[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Portal de indicadores Firplak";
  const worksheet = workbook.addWorksheet(inventoryWorksheetName(sheet));

  const columns: Array<{ header: string; key: string; width: number }> = [
    { header: "Artículo", key: "itemCode", width: 22 },
    { header: "Descripción", key: "item", width: 56 },
  ];
  if (sheet === "SALA") {
    columns.push(
      { header: "Bodega", key: "warehouse", width: 12 },
      { header: "Nombre de bodega", key: "warehouseName", width: 42 },
      { header: "Ciudad", key: "city", width: 16 },
      { header: "Tipo de sala", key: "roomType", width: 22 },
    );
  }
  columns.push(
    { header: "Tipo TOC", key: "tocType", width: 14 },
    { header: "Familia", key: "family", width: 16 },
    { header: "Disponible", key: "available", width: 14 },
  );
  worksheet.columns = columns;

  for (const row of rows) {
    worksheet.addRow({
      itemCode: row.itemCode,
      item: row.item,
      warehouse: row.warehouse,
      warehouseName: row.warehouseName,
      city: row.city ?? "",
      roomType: row.roomType ? roomTypeLabels[row.roomType] ?? row.roomType : "",
      tocType: row.tocType ?? "",
      family: row.family ?? "",
      available: row.available,
    });
  }

  const header = worksheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle" };
  worksheet.getColumn("itemCode").numFmt = textFormat;
  worksheet.getColumn("available").numFmt = quantityFormat;
  worksheet.getColumn("available").alignment = { horizontal: "right" };
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  return workbook.xlsx.writeBuffer();
}
