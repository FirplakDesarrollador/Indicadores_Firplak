import { redirect } from "next/navigation";

// /manufactura no es un informe: cada módulo tiene el suyo (lib/reports.ts, área Manufactura). Se abre Tiempo Real,
// la primera pestaña traspasada; si la persona no tiene ese permiso, el middleware la devuelve al portal.
// En la app, la pestaña por defecto es "Tablero de Control", que sigue pendiente (Semáforo y SharePoint).
export default function ManufacturaPage() {
  redirect("/manufactura/tiempo-real");
}
