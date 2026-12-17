import "server-only";
import { z } from "zod";
import { audit } from "./api";
import { orderStatusFrom } from "./csv";
import type { Store } from "./db";
import { patchOrder } from "./incidents";
import type { SessionUser } from "./types";

/**
 * Lectura de l'estat de les ordres a ROSMIMAN («estat OT -> BD» a l'esquema). Una ordre tancada a ROSMIMAN
 * passa a feta a Embat i la incidència queda resolta, pendent que el SAC la comprovi.
 * Arriba per CSV (pantalla d'Ordres) o per l'API v1, per quan hi hagi un connector directe.
 */
export const rosmimanSchema = z.object({
  ordres: z.array(z.object({
    ot: z.string().trim().max(30).optional(), ref: z.string().trim().max(40).optional(), estat: z.string().trim().min(1).max(40),
    hores: z.number().min(0).max(10000).nullish(), cost: z.number().min(0).max(1e8).nullish(),
  }).refine((x) => x.ot || x.ref, "Cal l'ordre d'Embat (ot) o la referència de ROSMIMAN (ref)")).min(1).max(2000),
});
export type RosmimanRow = z.infer<typeof rosmimanSchema>["ordres"][number];

export async function syncRosmiman(s: Store, by: SessionUser | string, rows: RosmimanRow[]) {
  const who: SessionUser = typeof by === "string" ? { _id: "rosmiman", name: by, email: "", role: "operatiu", orgId: "manteniment" } : by;
  let updated = 0, unchanged = 0;
  const errors: string[] = [], resolved: string[] = [];
  for (const [n, row] of rows.entries()) {
    const label = row.ot || row.ref || `fila ${n + 1}`;
    const status = orderStatusFrom(row.estat);
    if (!status) { errors.push(`${label}: estat «${row.estat}» desconegut`); continue; }
    const o = await s.orders.findOne(row.ot ? { _id: row.ot } : { "rosmiman.ref": row.ref });
    if (!o) { errors.push(`${label}: no hi ha cap ordre amb aquest codi`); continue; }
    const p = {
      ...(status !== o.status ? { status } : {}),
      ...(row.hores != null && row.hores !== o.hours ? { hours: row.hores } : {}),
      ...(row.cost != null && row.cost !== o.cost ? { cost: row.cost } : {}),
      ...(row.ref && row.ref !== o.rosmiman.ref ? { rosmimanRef: row.ref } : {}),
    };
    if (!Object.keys(p).length) { unchanged++; continue; }
    const before = await s.incidents.findOne({ _id: o.incidentId }, { projection: { status: 1 } });
    await patchOrder(s, who, o._id, p);
    const after = await s.incidents.findOne({ _id: o.incidentId }, { projection: { status: 1 } });
    if (before?.status !== "resolta" && after?.status === "resolta") resolved.push(o.incidentId);
    updated++;
  }
  await audit(s, who.name === "ROSMIMAN" ? "ROSMIMAN" : who, "importa.rosmiman", "ordres", `${updated} actualitzades, ${errors.length} errors`);
  return { updated, unchanged, resolved, errors };
}
