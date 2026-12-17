import { z } from "zod";
import { route } from "@/lib/api";
import { finishCall, fromCallSchema, incidentFromCall } from "@/lib/calls";

/** En penjar, el fill pot consultar el model d'IA fins a tres vegades (barrera): cal temps a Vercel. */
export const maxDuration = 60;
const body = z.discriminatedUnion("action", [fromCallSchema.extend({ action: z.literal("crea") }), z.object({ action: z.literal("tanca") })]);
/** «crea»: el SAC crea la incidència mentre parla. «tanca»: dona la trucada per acabada si Twilio no ho ha avisat. */
export const POST = route({ perm: "gestiona", body }, async ({ s, user, params, body: b }) => {
  if (b.action === "tanca") return finishCall(s, params.id);
  const { action: _a, ...rest } = b;
  return incidentFromCall(s, user, params.id, rest);
});
