import { z } from "zod";
import { HttpError, audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
const sla = z.object({ ack: z.number().int().min(1).max(100000), resolve: z.number().int().min(1).max(100000) });
const t = z.tuple([z.number(), z.number(), z.number()]).refine(([a, b, c]) => a < b && b < c, "Els tres nivells han d'anar de menys a més");
const body = z.object({
  sla: z.object({ P1: sla, P2: sla, P3: sla, P4: sla }), thresholds: z.object({ vent: t, onatge: t, pluja: t, temperatura: t }),
  limitedFactor: z.number().min(0).max(1), retentionDays: z.number().int().min(1).max(3650),
  aiAutoAccept: z.boolean(), aiMinConfidence: z.number().min(0.5).max(1), alertDirectLevel: z.enum(["groc", "taronja", "vermell"]), weatherMode: z.enum(["real", "simulada"]),
}).partial();
export const PATCH = route({ perm: "configura", body }, async ({ s, user, body: b }) => {
  if (!Object.keys(b).length) throw new HttpError(422, "No hi ha cap canvi");
  await s.settings.updateOne({ _id: "global" }, { $set: b }, { upsert: true });
  await audit(s, user, "configuracio.canvia", "global", Object.keys(b).join(", "));
  publish({ topic: "configuracio" });
});