import { z } from "zod";
import { HttpError, audit, route } from "@/lib/api";
export const PATCH = route({ perm: "configura", body: z.object({ active: z.boolean() }) }, async ({ s, user, params, body }) => {
  if (params.id === user._id) throw new HttpError(409, "No pots desactivar el teu propi usuari");
  await s.users.updateOne({ _id: params.id }, { $set: { active: body.active } });
  if (!body.active) await s.sessions.deleteMany({ userId: params.id });
  await audit(s, user, body.active ? "usuari.activa" : "usuari.desactiva", params.id);
});