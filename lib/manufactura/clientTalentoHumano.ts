"use client";

import { createClient } from "@supabase/supabase-js";
import { fetchPorModulo, origenPortal } from "@/lib/manufactura/proxyPorModulo";

// Cliente supabase-js de Talento Humano para los componentes copiados de la app de Manufactura (supabaseTalentoHumano
// en la app), contra el proxy de solo lectura del módulo de la página abierta (lib/manufactura/proxyPorModulo.ts
// reescribe /api/manufactura/th a /api/manufactura/<módulo>/th). La llave de aquí no es secreta: el proxy la ignora.
export const supabaseTalentoHumano = createClient(`${origenPortal}/api/manufactura/th`, "portal-proxy", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchPorModulo("th") },
});

// Mismo cliente con el nombre que usa lib/mtto-autonomo/supabaseTH.ts de la app (Plan de Vigilancia).
export const supabaseTH = supabaseTalentoHumano;
