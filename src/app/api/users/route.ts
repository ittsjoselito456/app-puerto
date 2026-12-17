import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError, audit, route } from "@/lib/api";
import { hashPassword } from "@/lib/auth";
import { ROLES, type RoleId } from "@/lib/domain";
const body = z.object({
  name: z.string().trim().min(2).max(80), email: z.email("El correu no és vàlid").toLowerCase(), orgId: z.string().max(40),
  role: z.enum(Object.keys(ROLES) as [RoleId, ...RoleId[]]), password: z.string().min(10, "Mínim 10 caràcters").max(200),
});
export const POST = route({ perm: "configura", body }, async ({ s, user, body: b }) => {
  if (await s.users.findOne({ email: b.email })) throw new HttpError(409, "Ja hi ha algú amb aquest correu");
  const { password, ...rest } = b;
  const _id = randomUUID();
  await s.users.insertOne({ _id, ...rest, passwordHash: await hashPassword(password), active: true, createdAt: new Date() });
  await audit(s, user, "usuari.crea", _id, b.email);
  return { _id };
});