import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, route } from "@/lib/api";
import { sha256 } from "@/lib/auth";
export const POST = route({ perm: "configura", body: z.object({ name: z.string().trim().min(2, "Posa un nom a la clau").max(60) }) }, async ({ s, user, body }) => {
  const key = `embat_${randomBytes(24).toString("base64url")}`;
  const _id = randomUUID();
  await s.apiKeys.insertOne({ _id, name: body.name, prefix: key.slice(0, 11), hash: sha256(key), createdAt: new Date(), createdBy: user.name, lastUsedAt: null, calls: 0, revokedAt: null });
  await audit(s, user, "clau.crea", _id, body.name);
  return { _id, key }; // només es mostra aquesta vegada
});