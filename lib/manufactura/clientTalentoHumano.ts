"use client";

import { createClient } from "@supabase/supabase-js";

// Cliente supabase-js de Talento Humano para los componentes copiados de la app de Manufactura (supabaseTalentoHumano
// en la app), contra el proxy de solo lectura app/api/manufactura/th. La llave de aquí no es secreta: el proxy la ignora.
const origen = typeof window === "undefined" ? "http://localhost" : window.location.origin;

export const supabaseTalentoHumano = createClient(`${origen}/api/manufactura/th`, "portal-proxy", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// Mismo cliente con el nombre que usa lib/mtto-autonomo/supabaseTH.ts de la app (Plan de Vigilancia).
export const supabaseTH = supabaseTalentoHumano;
