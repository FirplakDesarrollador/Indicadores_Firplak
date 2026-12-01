"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { formatDate } from "@/lib/dashboard/format";

/**
 * Registro diario de reparación especial (App_Moldes: DailySpecialIndicators.tsx).
 * Solo las cuentas de `responsables_indicadores_moldes` pueden guardar; el servidor
 * reenvía el token del responsable a Supabase para que apliquen RLS y el trigger de auditoría.
 */

const TOKEN_KEY = "moldes-diarios-token";
const MAX_DAYS = 62;

function datesInRange(start: string, end: string): string[] {
  if (!start || !end || start > end) return [];
  const dates: string[] = [];
  const cur = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cur <= last && dates.length <= MAX_DAYS) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

async function readError(res: Response, fallback: string) {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error || fallback;
}

export default function DailySpecialIndicators({ start, end }: { start: string; end: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [responsible, setResponsible] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [accessMessage, setAccessMessage] = useState("");
  const [operators, setOperators] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  const dates = useMemo(() => datesInRange(start, end), [start, end]);
  const validRange = dates.length > 0 && dates.length <= MAX_DAYS;

  const clearSession = useCallback((reason?: string) => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setResponsible(null);
    if (reason) setAccessMessage(reason);
  }, []);

  // Recupera la sesión guardada en esta pestaña y verifica que siga autorizada.
  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (!saved) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    fetch("/api/moldes/diarios/sesion", { headers: { Authorization: `Bearer ${saved}` }, cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          clearSession(await readError(res, "La sesión expiró. Vuelve a iniciar sesión."));
          return;
        }
        const body = (await res.json()) as { nombre: string };
        setToken(saved);
        setResponsible(body.nombre);
      })
      .catch(() => !cancelled && clearSession("No se pudo verificar el permiso. Revisa la conexión."))
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // Carga los operarios ya guardados del período.
  useEffect(() => {
    setOperators({});
    setMessage("");
    setFailed(false);
    if (!token || !validRange) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/moldes/diarios?desde=${start}&hasta=${end}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          clearSession(await readError(res, "La sesión expiró. Vuelve a iniciar sesión."));
          return;
        }
        if (!res.ok) throw new Error(await readError(res, "No se pudieron recuperar los operarios guardados."));
        const body = (await res.json()) as { operarios: Record<string, number | null> };
        setOperators(
          Object.fromEntries(
            Object.entries(body.operarios).map(([fecha, ops]) => [fecha, ops === null ? "" : String(ops)]),
          ),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailed(true);
        setMessage(error instanceof Error ? error.message : "No se pudieron recuperar los operarios guardados.");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token, start, end, validRange, clearSession]);

  async function authorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAccessMessage("");
    try {
      const res = await fetch("/api/moldes/diarios/sesion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!res.ok) {
        setAccessMessage(await readError(res, "No se pudo iniciar sesión."));
        return;
      }
      const body = (await res.json()) as { accessToken: string; nombre: string };
      sessionStorage.setItem(TOKEN_KEY, body.accessToken);
      setToken(body.accessToken);
      setResponsible(body.nombre);
    } catch {
      setAccessMessage("No se pudo conectar con el servidor. Intenta nuevamente.");
    } finally {
      setPassword("");
      setAuthBusy(false);
    }
  }

  async function closeAuthorization() {
    if (!token) return;
    setAuthBusy(true);
    try {
      await fetch("/api/moldes/diarios/sesion", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } finally {
      clearSession();
      setAuthBusy(false);
    }
  }

  async function save() {
    if (!token || !responsible) return;
    setMessage("");
    setFailed(false);
    const parsed: Record<string, number> = {};
    for (const date of dates) {
      const raw = operators[date] ?? "";
      const value = Number(raw);
      if (raw === "" || !Number.isSafeInteger(value) || value < 0) {
        setFailed(true);
        setMessage("Ingresa un número entero de operarios, desde cero, para cada fecha.");
        return;
      }
      parsed[date] = value;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/moldes/diarios", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ desde: start, hasta: end, operarios: parsed }),
      });
      if (res.status === 401 || res.status === 403) {
        clearSession(await readError(res, "La sesión expiró. Vuelve a iniciar sesión."));
        return;
      }
      if (!res.ok) throw new Error(await readError(res, "No se pudieron guardar los indicadores."));
      const body = (await res.json()) as { saved: number };
      setMessage(`Se guardaron los indicadores de ${body.saved} día(s).`);
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "No se pudieron guardar los indicadores.");
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || loading || !responsible || checking || !validRange;

  return (
    <section className="billing-panel">
      <div className="billing-panel-heading">
        <div>
          <span className="billing-panel-kicker">REPARACIÓN ESPECIAL · REGISTRO DIARIO</span>
          <h2>Registro diario de reparación especial ({dates.length} días)</h2>
        </div>
      </div>
      <p className="moldes-rule-note">
        Planta principal. Ingresa los operarios de cada fecha del período y guarda: se calculan comprometidos,
        entregados (anticipados, en fecha, tarde), nivel de servicio y productividad por día en
        indicadores_fabricacion_moldes. Los días ya registrados se actualizan. El guardado está reservado a Sara
        Aguilar y Brian Sánchez.
      </p>

      {checking ? (
        <p className="moldes-rule-note" role="status">Verificando autorización…</p>
      ) : responsible ? (
        <div className="moldes-inline-input">
          <span className="moldes-cat-label">Guardado autorizado: {responsible}</span>
          <button type="button" className="billing-secondary-button" disabled={busy || authBusy} onClick={closeAuthorization}>
            Cerrar autorización
          </button>
        </div>
      ) : (
        <form onSubmit={authorize} className="moldes-inline-input moldes-daily-auth">
          <label className="moldes-cat-label">
            Correo del responsable
            <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="moldes-cat-label">
            Contraseña
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button type="submit" className="billing-primary-button" disabled={authBusy}>
            {authBusy ? "Autorizando…" : "Autorizar guardado"}
          </button>
        </form>
      )}
      {accessMessage && <p role="alert" className="moldes-daily-message is-error">{accessMessage}</p>}

      {!validRange ? (
        <p className="moldes-rule-note" role="alert">
          Selecciona un período válido de hasta {MAX_DAYS} días en los filtros.
        </p>
      ) : (
        <fieldset className="moldes-ops-grid moldes-daily-grid" disabled={disabled}>
          {dates.map((date) => (
            <label key={date} className="moldes-ops-day">
              <span>{formatDate(date)}</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                aria-label={`Operarios activos ${date}`}
                value={operators[date] ?? ""}
                onChange={(e) => setOperators((prev) => ({ ...prev, [date]: e.target.value }))}
              />
            </label>
          ))}
        </fieldset>
      )}

      <div className="moldes-inline-input">
        <button type="button" className="billing-primary-button" disabled={disabled} onClick={save}>
          {loading ? "Recuperando operarios…" : busy ? "Calculando y guardando…" : "Calcular y guardar días"}
        </button>
      </div>
      {message && (
        <p role={failed ? "alert" : "status"} className={`moldes-daily-message ${failed ? "is-error" : "is-ok"}`}>
          {message}
        </p>
      )}
    </section>
  );
}
