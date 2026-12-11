// Pruebas aisladas del contrato, permisos por ruta y proxies; sin red ni credenciales reales.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { test } from 'node:test';
import { createRequire } from 'node:module';
const requireNode = createRequire(import.meta.url);
const root = process.cwd();
const request = (query = '') => ({ nextUrl: new URL(`https://portal.test/api/semaforo-produccion?${query}`), signal: new AbortController().signal });

function load(relative, env = {}, fetcher = () => { throw new Error('Unexpected network call'); }) {
  const file = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const exports = {};
  const context = {
    exports, process: { env }, URL, URLSearchParams, Headers, Response, Request, AbortSignal,
    console: { error() {} }, fetch: fetcher,
    require: name => name.startsWith('@/') ? load(`${name.slice(2)}.ts`, env, fetcher) : requireNode(name),
  };
  vm.runInNewContext(output, context, { filename: file });
  return exports;
}

test('Consulta y exportacion comparten todos los filtros; Excel omite paginacion', () => {
  const { emptyFilters, semaforoParams, missingDeliveryLabel } = load('lib/semaforo-produccion/filters.ts');
  const filters = { ...emptyFilters, search: '  Pedido 500  ', planta: 'PLANTA A', colorFirplak: missingDeliveryLabel, fechaEntregaDesde: '2026-12-01', fechaEntregaHasta: '2026-12-10' };
  const page = semaforoParams(filters, 3), excel = semaforoParams(filters);
  assert.equal(page.get('page'), '3'); assert.equal(page.get('pageSize'), '50');
  assert.equal(page.get('search'), 'Pedido 500'); assert.equal(excel.get('colorFirplak'), missingDeliveryLabel);
  page.delete('page'); page.delete('pageSize'); assert.equal(page.toString(), excel.toString());
  assert.equal(excel.has('estado'), false);
});

test('L4 y estados desconocidos conservan el mensaje completo', () => {
  const { colorLabel, colorTone, missingDeliveryLabel } = load('lib/semaforo-produccion/filters.ts');
  assert.equal(colorLabel(missingDeliveryLabel), missingDeliveryLabel);
  assert.equal(colorTone(missingDeliveryLabel), 'neutral'); assert.equal(colorLabel('SIN LIBERAR'), 'Sin liberar');
});

test('Catalogo protege pagina, consulta y descarga con el mismo permiso', () => {
  const { reportForPath } = load('lib/reports.ts');
  for (const pathname of ['/semaforo-produccion', '/api/semaforo-produccion', '/api/semaforo-produccion/export']) {
    assert.equal(reportForPath(pathname)?.slug, 'semaforo-produccion');
  }
  assert.equal(reportForPath('/api/semaforo-produccion-otro'), undefined);
});

test('Proxy reenvia filtros y autorizacion solo al upstream, sin cache', async () => {
  let call;
  const { GET } = load('app/api/semaforo-produccion/route.ts', { REPORTING_API_URL: 'https://fixture.test/', REPORTING_API_TOKEN: 'dummy-test-token' }, async (url, options) => {
    call = { url, options }; return Response.json({ rows: [], marker: 'fixture' });
  });
  const response = await GET(request('planta=PLANTA+A&page=2&colorProduccion=SIN+LIBERAR'));
  assert.equal(response.status, 200); assert.equal((await response.json()).marker, 'fixture');
  assert.equal(call.url.pathname, '/api/v1/semaforo-produccion'); assert.equal(call.url.searchParams.get('page'), '2');
  assert.equal(call.url.searchParams.get('colorProduccion'), 'SIN LIBERAR');
  assert.equal(call.options.headers.get('Authorization'), 'Bearer dummy-test-token'); assert.equal(call.options.cache, 'no-store');
  assert.equal(response.headers.get('Authorization'), null); assert.match(response.headers.get('cache-control'), /no-store/);
});

test('Sin configuracion, devuelve 503 sin llamar servicios', async () => {
  const { GET } = load('app/api/semaforo-produccion/route.ts');
  assert.equal((await GET(request())).status, 503);
});

test('HTML de upstream no se presenta como datos ni como respuesta exitosa', async () => {
  const { GET } = load('app/api/semaforo-produccion/route.ts', { REPORTING_API_URL: 'https://fixture.test' }, async () => new Response('<html>Login</html>', { headers: { 'Content-Type': 'text/html' } }));
  const response = await GET(request()); assert.equal(response.status, 502); assert((await response.json()).error);
});

test('El proxy preserva errores 403 y captura JSON invalido como 502', async () => {
  const env = { REPORTING_API_URL: 'https://fixture.test' };
  let GET = load('app/api/semaforo-produccion/route.ts', env, async () => Response.json({ error: 'Acceso denegado' }, { status: 403 })).GET;
  assert.equal((await GET(request())).status, 403);
  GET = load('app/api/semaforo-produccion/route.ts', env, async () => new Response('{', { headers: { 'Content-Type': 'application/json' } })).GET;
  assert.equal((await GET(request())).status, 502);
});

test('Exportacion reenvia el flujo y filtros, sin limitarse a la pagina visible', async () => {
  let call;
  const contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const { GET } = load('app/api/semaforo-produccion/export/route.ts', { REPORTING_API_URL: 'https://fixture.test', REPORTING_API_TOKEN: 'dummy-test-token' }, async (url, options) => {
    call = { url, options }; return new Response(new Uint8Array([80, 75, 3, 4]), { headers: { 'Content-Type': contentType } });
  });
  const response = await GET(request('planta=PLANTA+B&page=2&pageSize=50&cumplimientoPlanta=Sin+Liberar'));
  assert.equal(response.status, 200); assert.equal(call.url.pathname, '/api/v1/semaforo-produccion/export');
  assert.equal(call.url.searchParams.get('planta'), 'PLANTA B'); assert.equal(call.url.searchParams.get('cumplimientoPlanta'), 'Sin Liberar');
  assert.equal(call.url.searchParams.has('page'), false); assert.equal(call.url.searchParams.has('pageSize'), false);
  assert.equal(response.headers.get('content-type'), contentType); assert.match(response.headers.get('content-disposition'), /semaforo-produccion.xlsx/);
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('hex'), '504b0304');
});
