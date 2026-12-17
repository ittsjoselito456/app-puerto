import "server-only";
import { randomUUID } from "node:crypto";
import type { Store } from "./db";
import type { Change } from "./types";

const show = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, 500);

/** Desa què ha canviat, camp a camp, amb el valor d'abans. Res no se sobreescriu sense deixar rastre. */
export async function recordChanges(s: Store, by: string, entity: Change["entity"], entityId: string, before: object, after: object) {
  const at = new Date();
  const b = before as Record<string, unknown>;
  const rows: Change[] = Object.entries(after)
    .filter(([k, v]) => k !== "updatedAt" && !k.includes("$") && show(b[k]) !== show(v))
    .map(([field, v]) => ({ _id: randomUUID(), at, by, entity, entityId, field, from: show(b[field]), to: show(v) }));
  if (rows.length) await s.changes.insertMany(rows);
  return rows.length;
}
