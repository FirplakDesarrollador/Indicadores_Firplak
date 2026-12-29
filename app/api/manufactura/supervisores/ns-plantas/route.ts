// Nivel de servicio por planta y mes para Supervisores (en la app, /api/indicadores/ns-plantas). Es la misma consulta a la
// Reporting API que usa el informe ns-plantas (app/api/ns-plantas/route.ts); aquí va bajo el permiso
// manufactura-supervisores, para no exigir también el de ns-plantas.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export { GET } from "@/app/api/ns-plantas/route";
