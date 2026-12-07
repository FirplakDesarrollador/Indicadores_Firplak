// Prueba la lógica relacional del SQL real con SQLite (Node >= 22).
// No sustituye la ejecución T-SQL ni la conciliación en SQL Server.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('./02_consolidacion_kits.sql', import.meta.url), 'utf8');
const start = source.indexOf(';WITH Orden AS (');
const end = source.indexOf('\nSELECT DocEntry, DocNum, Series, DocDate, CardCode, CardName,', start);
assert.ok(start >= 0 && end > start, 'No se encontró el bloque relacional del SQL.');
const statements = source.slice(start + 1, end).replace(/--[^\n]*/g, '').split(';').filter(s => s.trim());
assert.equal(statements.length, 2);
const sqliteSql = statements.map(statement => {
  const into = statement.match(/\bINTO\s+(#\w+)/i);
  assert.ok(into, 'Cada bloque debe materializar un resultado.');
  const body = statement.replace(into[0], '').replaceAll('#', '_').replace(/\bISNULL\(/gi, 'IFNULL(');
  return `CREATE TABLE ${into[1].replace('#', '_')} AS ${body};`;
}).join('\n');

function run(lines) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE _KitLineas (
    DocEntry INTEGER, LineNum INTEGER, VisOrder INTEGER, TreeType TEXT,
    PrntLnNum INTEGER, TaxOnly TEXT, CostoOriginal REAL, LineTotal REAL, Posicion INTEGER
  )`);
  const insert = db.prepare('INSERT INTO _KitLineas VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  lines.forEach((line, index) => insert.run(
    line.doc ?? 170228, line.line ?? index, line.order ?? index,
    line.type, line.parent ?? null, line.tax ?? 'N', line.cost ?? null,
    line.sale ?? 0, line.position ?? index + 1,
  ));
  db.exec(sqliteSql);
  const rows = db.prepare('SELECT * FROM _KitCostos ORDER BY DocEntry, Posicion').all();
  const detail = db.prepare('SELECT * FROM _KitVinculos ORDER BY DocEntry, Posicion').all();
  db.close();
  return { rows, detail };
}

const header = { type: 'S', cost: 260129.94, sale: 500337 };
const child = { type: 'I', cost: 0 };

const sample = run([header, child, child]);
assert.equal(sample.rows.length, 1);
assert.equal(sample.rows[0].Componentes, 2);
assert.equal(sample.rows[0].CostoInforme, 260129.94);
assert.equal(sample.rows[0].RequiereRevision, 0);
assert.equal(sample.rows[0].EstadoCosto, 'COSTO EN ENCABEZADO');
assert.equal(sample.detail[1].LineaKit, 0);
assert.equal(sample.detail[2].LineaKit, 0);

const repeated = run([header, child, { ...header, cost: 80 }, child]);
assert.equal(repeated.rows.length, 2);
assert.deepEqual(repeated.rows.map(r => r.CostoInforme), [260129.94, 80]);
assert.deepEqual(repeated.detail.filter(r => r.TreeType === 'I').map(r => r.LineaKit), [0, 2]);

const independent = run([header, child, { type: 'N', cost: 15, sale: 30 }, child]);
assert.equal(independent.rows.length, 3);
assert.equal(independent.rows[1].EstadoCosto, 'ARTICULO');
assert.equal(independent.rows[2].EstadoCosto, 'ESTRUCTURA PENDIENTE');
assert.equal(independent.rows[2].CostoInforme, null);

const components = run([{ ...header, cost: 0 }, { ...child, cost: 25 }, { ...child, cost: 50 }]);
assert.equal(components.rows[0].CostoInforme, 75);
assert.equal(components.rows[0].RequiereRevision, 1);

const conflict = run([header, { ...child, cost: 25 }]);
assert.equal(conflict.rows[0].EstadoCosto, 'COSTO EN KIT Y COMPONENTES');
assert.equal(conflict.rows[0].CostoInforme, null);

const offsetting = run([header, { ...child, cost: 25 }, { ...child, cost: -25 }]);
assert.equal(offsetting.rows[0].CostoInforme, null, 'Costos opuestos no ocultan el conflicto.');

const missing = run([header, { type: 'I', cost: null }]);
assert.equal(missing.rows[0].EstadoCosto, 'COSTO DE COMPONENTES SIN DATO');
assert.equal(missing.rows[0].CostoInforme, null);

const taxBoundary = run([header, { type: 'N', cost: 0, tax: 'Y' }, child]);
assert.equal(taxBoundary.detail[2].LineaKit, null, 'TaxOnly no debe eliminar una frontera.');

const otherDoc = run([header, { ...child, doc: 99 }]);
assert.equal(otherDoc.rows.find(r => r.DocEntry === 99).EstadoCosto, 'ESTRUCTURA PENDIENTE');

const parent = run([header, { ...child, parent: 0 }]);
assert.equal(parent.detail[1].LineaKit, null, 'El parentesco explícito aún no está validado.');

const saleInChild = run([header, { ...child, sale: 100 }]);
assert.equal(saleInChild.rows[0].EstadoCosto, 'VENTA EN COMPONENTES');
assert.equal(saleInChild.rows[0].CostoInforme, null);

const production = run([{ type: 'P', cost: 685000, sale: 993193 }]);
assert.equal(production.rows[0].EstadoCosto, 'ARTICULO');
assert.equal(production.rows[0].CostoInforme, 685000);
assert.equal(production.rows[0].RequiereRevision, 0);

const negativeMargin = run([{ type: 'P', cost: 108000, sale: 102857 }]);
assert.equal(negativeMargin.rows[0].CostoInforme, 108000);
assert.equal(negativeMargin.rows[0].LineTotal - negativeMargin.rows[0].CostoInforme, -5143);
assert.equal(negativeMargin.rows[0].RequiereRevision, 0, 'Una venta menor al costo no es una estructura inválida.');

const productionBoundary = run([header, child, { type: 'P', cost: 164996.24, sale: 588235.29 }, child]);
assert.equal(productionBoundary.rows[1].CostoInforme, 164996.24);
assert.equal(productionBoundary.detail[3].LineaKit, null, 'P corta el bloque del kit S anterior.');
assert.equal(productionBoundary.rows[2].EstadoCosto, 'ESTRUCTURA PENDIENTE');

const productionMissingCost = run([{ type: 'P', cost: null, sale: 100 }]);
assert.equal(productionMissingCost.rows[0].CostoInforme, null);
assert.equal(productionMissingCost.rows[0].RequiereRevision, 1, 'P con costo nulo no se confirma.');

const productionAndAccessory = run([
  { type: 'P', cost: 177079.36, sale: 435570.60 },
  { type: 'N', cost: 10562.26, sale: 43530 },
]);
assert.equal(productionAndAccessory.rows.length, 2);
assert.deepEqual(productionAndAccessory.rows.map(r => r.CostoInforme), [177079.36, 10562.26]);
assert.ok(productionAndAccessory.detail.every(r => r.LineaKit === null));

const unknown = run([{ type: 'Z', cost: 10 }]);
assert.equal(unknown.rows[0].EstadoCosto, 'TIPO DE ARBOL PENDIENTE');

console.log('17 escenarios de consolidación correctos. Pendiente validar la corrección P en SQL Server.');
