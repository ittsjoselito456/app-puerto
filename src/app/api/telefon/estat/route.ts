import type { NextRequest } from "next/server";
import { finishCall } from "@/lib/calls";
import { store } from "@/lib/db";
import { later } from "@/lib/later";
import { twilioError, twilioParams } from "@/lib/twilio-route";

/** En penjar, el fill pot consultar el model d'IA fins a tres vegades (barrera): cal temps a Vercel. */
export const maxDuration = 60;

/** «Call status changes» del número de Twilio. Per si no arriba el final de la transcripció. */
export async function POST(req: NextRequest) {
  try {
    const p = await twilioParams(req);
    if (["completed", "busy", "failed", "no-answer", "canceled"].includes(p.CallStatus)) { const s = await store(); later(() => finishCall(s, p.CallSid)); }
    return new Response(null, { status: 204 });
  } catch (e) { return twilioError(e); }
}
