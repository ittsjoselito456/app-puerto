import { z } from "zod";
import { audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
const body = z.object({ email: z.union([z.literal(""), z.email("El correu no és vàlid")]), phone: z.string().trim().max(30) });
export const PATCH = route({ perm: "configura", body }, async ({ s, user, params, body: b }) => {
  await s.orgs.updateOne({ _id: params.id }, { $set: b });
  await audit(s, user, "agent.edita", params.id);
  publish({ topic: "configuracio" });
});