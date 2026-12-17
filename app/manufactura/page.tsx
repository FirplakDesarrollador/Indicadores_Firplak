import { redirect } from "next/navigation";

// En la app, la pestaña por defecto es "Tablero de Control". Mientras se traspasa, se abre Tiempo Real (la primera).
export default function ManufacturaPage() {
  redirect("/manufactura/tiempo-real");
}
