import { HttpError, route } from "@/lib/api";
import { numberFrom, parseCsv } from "@/lib/csv";
import { syncRosmiman } from "@/lib/rosmiman";

/** CSV exportat de ROSMIMAN: OT_EMBAT o REF_ROSMIMAN, ESTADO i, si hi són, HORAS i COSTE_EUR. */
export const POST = route({ perm: "actualitza" }, async ({ req, s, user }) => {
  if (user.role === "extern") throw new HttpError(403, "Només per al personal del port");
  const f = (await req.formData()).get("file");
  if (!(f instanceof File) || !f.size) throw new HttpError(422, "Tria el fitxer CSV");
  if (f.size > 5 * 1024 * 1024) throw new HttpError(413, "El fitxer supera els 5 MB");
  const rows = parseCsv(await f.text());
  if (!rows.length) throw new HttpError(422, "El fitxer és buit");
  const col = (r: Record<string, string>, ...ks: string[]) => ks.map((k) => r[k]).find((v) => v) ?? "";
  if (!rows.some((r) => col(r, "ESTADO", "ESTAT", "STATUS"))) throw new HttpError(422, "Falta la columna ESTADO");
  return syncRosmiman(s, user, rows.map((r) => ({
    ot: col(r, "OT_EMBAT", "OT") || undefined, ref: col(r, "REF_ROSMIMAN", "REF", "REFERENCIA") || undefined, estat: col(r, "ESTADO", "ESTAT", "STATUS"),
    hores: numberFrom(col(r, "HORAS", "HORES")), cost: numberFrom(col(r, "COSTE_EUR", "COST", "COSTE")),
  })).filter((r) => (r.ot || r.ref) && r.estat));
});
