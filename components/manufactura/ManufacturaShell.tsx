"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { canViewReport, getUserAccess, type UserAccess } from "@/lib/auth/access";
import { manufacturaNavigation } from "@/lib/dashboard/navigation";
import { reportForPath } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";

// Marco del portal (menú lateral y barra superior) alrededor de cada módulo traspasado de la app de Manufactura.
// Cada módulo es un informe propio (lib/reports.ts): el menú solo muestra los que la persona puede abrir.
// Esto es solo presentación; quien bloquea de verdad es el middleware (por la ruta de la página y de su API).
// .mf-root aplica el reinicio y el fondo de la app (app/manufactura/manufactura.css).
export default function ManufacturaShell({ activeHref, title, children }: { activeHref: string; title: string; children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [access, setAccess] = useState<UserAccess | null>(null);

  useEffect(() => {
    getUserAccess(supabase).then(setAccess).catch(() => setAccess(null));
  }, [supabase]);

  const navigation = useMemo(() => manufacturaNavigation
    .map((group) => ({
      ...group,
      items: group.items.filter(({ href }) => {
        if (href === activeHref) return true;
        const report = reportForPath(href);
        return Boolean(access && report && canViewReport(access, report.slug));
      }),
    }))
    .filter((group) => group.items.length > 0), [access, activeHref]);

  return <DashboardShell navigation={navigation} activeHref={activeHref} title={title}>
    <div className="mf-root w-full max-w-[1900px] mx-auto p-2 sm:p-4 pb-6">{children}</div>
  </DashboardShell>;
}
