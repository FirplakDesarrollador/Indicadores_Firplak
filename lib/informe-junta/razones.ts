// Normalización de la razón de pérdida (hallazgo H2 de llm-wiki/proyectos/informe-junta-canal-propio.md).
// razon_perdida es texto libre con variantes de la misma razón ("RED - Mac" / "RED- MAC"):
// se comparan sin tildes, mayúsculas, espacios ni signos y se muestran con el texto del catálogo CRM_RazonesPerdida.

export type RazonCatalogo = { descripcion: string | null; is_active: boolean | null };

export const sinRazon = "Sin razón registrada";

// Variantes que no se resuelven solo quitando signos.
const aliases: Record<string, string> = {
  nnovacomprar: "nnovaacomprar",
};

function keyOf(value: string) {
  const key = value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return aliases[key] ?? key;
}

export function createRazonNormalizer(catalogo: RazonCatalogo[]) {
  const labels = new Map<string, string>();
  // Las activas primero: si una inactiva tiene la misma clave, manda el texto de la activa.
  const ordered = [...catalogo].sort((a, b) => Number(Boolean(b.is_active)) - Number(Boolean(a.is_active)));
  for (const item of ordered) {
    const label = item.descripcion?.trim();
    if (!label) continue;
    const key = keyOf(label);
    if (key && !labels.has(key)) labels.set(key, label);
  }

  return (value: string | null) => {
    const text = value?.trim();
    if (!text) return sinRazon;
    const key = keyOf(text);
    if (!key) return sinRazon;
    let label = labels.get(key);
    if (!label) {
      // Fuera del catálogo: se agrupa por clave con el primer texto que aparezca.
      label = text.replace(/\s+/g, " ");
      labels.set(key, label);
    }
    return label;
  };
}
