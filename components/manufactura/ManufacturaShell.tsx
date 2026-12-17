"use client";

import type { ReactNode } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { manufacturaNavigation } from "@/lib/dashboard/navigation";

// Marco del portal (menú lateral y barra superior) alrededor de cada pestaña copiada del Tablero de Control de Manufactura.
// .mf-root aplica el reinicio y el fondo de la app (app/manufactura/manufactura.css).
export default function ManufacturaShell({ activeHref, title, children }: { activeHref: string; title: string; children: ReactNode }) {
  return <DashboardShell navigation={manufacturaNavigation} activeHref={activeHref} title={title}>
    <div className="mf-root w-full max-w-[1900px] mx-auto p-2 sm:p-4 pb-6">{children}</div>
  </DashboardShell>;
}
