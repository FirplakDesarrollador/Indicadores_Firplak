import { NextRequest, NextResponse } from "next/server";
import {
  DailyAuthError,
  getResponsibleName,
  readBearerToken,
  signInResponsible,
  signOutResponsible,
} from "@/lib/moldes/diarios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

function errorResponse(error: unknown) {
  if (error instanceof DailyAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: noStore });
  }
  console.error("Error en la sesión del registro diario de moldes", error);
  return NextResponse.json(
    { error: "No se pudo conectar con Supabase. Intenta nuevamente." },
    { status: 500, headers: noStore },
  );
}

/** Inicia sesión del responsable. La contraseña no se guarda: solo se reenvía a Supabase Auth. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      return NextResponse.json({ error: "Ingresa correo y contraseña." }, { status: 400, headers: noStore });
    }
    const session = await signInResponsible(email, password);
    return NextResponse.json(session, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Verifica que el token siga vigente y autorizado. */
export async function GET(request: NextRequest) {
  try {
    const token = readBearerToken(request.headers.get("authorization"));
    const nombre = await getResponsibleName(token);
    return NextResponse.json({ nombre }, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const token = readBearerToken(request.headers.get("authorization"));
    await signOutResponsible(token);
  } catch {
    // Cerrar sesión es idempotente: el cliente descarta el token igualmente.
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
