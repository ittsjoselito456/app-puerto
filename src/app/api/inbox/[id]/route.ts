import { z } from "zod";
import { route } from "@/lib/api";
import { accept, acceptSchema, reject } from "@/lib/inbox";
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accepta"), edit: acceptSchema.default({}), mergeInto: z.string().trim().max(30).nullish() }),
  z.object({ action: z.literal("rebutja") }),
]);
export const POST = route({ perm: "gestiona", body }, ({ s, user, params, body: b }) => (b.action === "accepta" ? accept(s, user, params.id, b.edit, { mergeInto: b.mergeInto }) : reject(s, user, params.id)));
