import { NextRequest, NextResponse } from "next/server";
import {
  DailyAuthError,
  MAX_DAILY_RANGE_DAYS,
  datesInRange,
  isIsoDate,
  loadSavedOperators,
  readBearerToken,
  saveDailyIndicators,
} from "@/lib/moldes/diarios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store, max-age=0" };

function errorResponse(error: unknown) {
  if (error instanceof DailyAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: noStore });
  }
  console.error("Error en el registro diario de moldes", error);
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Error inesperado en el registro diario." },
    { status: 500, headers: noStore },
  );
}

function validateRange(start: string | null, end: string | null): string | null {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) return "Selecciona un período válido.";
  if (datesInRange(start, end).length > MAX_DAILY_RANGE_DAYS) {
    return `El período no puede superar ${MAX_DAILY_RANGE_DAYS} días.`;
  }
  return null;
}

/** Operarios ya guardados en el rango. */
export async function GET(request: NextRequest) {
  try {
    const token = readBearerToken(request.headers.get("authorization"));
    const sp = request.nextUrl.searchParams;
    const start = sp.get("desde");
    const end = sp.get("hasta");
    const invalid = validateRange(start, end);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400, headers: noStore });
    const operarios = await loadSavedOperators(token, start!, end!);
    return NextResponse.json({ operarios }, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Calcula y guarda los indicadores diarios del período con la sesión del responsable. */
export async function POST(request: NextRequest) {
  try {
    const token = readBearerToken(request.headers.get("authorization"));
    const body = (await request.json().catch(() => ({}))) as {
      desde?: string;
      hasta?: string;
      operarios?: Record<string, unknown>;
    };
    const start = body.desde ?? null;
    const end = body.hasta ?? null;
    const invalid = validateRange(start, end);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400, headers: noStore });

    const operators: Record<string, number> = {};
    for (const fecha of datesInRange(start!, end!)) {
      const value = body.operarios?.[fecha];
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        return NextResponse.json(
          { error: "Ingresa un número entero de operarios, desde cero, para cada fecha." },
          { status: 400, headers: noStore },
        );
      }
      operators[fecha] = value;
    }

    const result = await saveDailyIndicators(token, start!, end!, operators);
    return NextResponse.json(result, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
