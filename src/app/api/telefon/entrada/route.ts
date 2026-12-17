import type { NextRequest } from "next/server";
import { callConfig, startCall } from "@/lib/calls";
import { store } from "@/lib/db";
import { afterDialTwiml, incomingTwiml } from "@/lib/twilio";
import { publicBase, twilioError, twilioParams, xml } from "@/lib/twilio-route";

/**
 * Webhook «A call comes in» del número de Twilio. Respon amb TwiML: avís que es transcriu, transcripció en directe
 * de la veu de qui truca i pas al telèfon del SAC (TWILIO_FORWARD_TO). Amb ?pas=dial rep el final del <Dial>.
 */
export async function POST(req: NextRequest) {
  try {
    const p = await twilioParams(req);
    const cfg = callConfig();
    if (req.nextUrl.searchParams.get("pas") === "dial") return xml(afterDialTwiml(cfg, p.DialCallStatus ?? ""));
    const s = await store();
    await startCall(s, p);
    const base = publicBase(req);
    // Els noms de les zones ajuden el reconeixement de veu («Ponts Petxina», «Serrallo»...)
    const zones = await s.zones.find({}, { projection: { name: 1 } }).toArray();
    return xml(incomingTwiml(cfg, `${base}/api/telefon/transcripcio`, `${base}/api/telefon/entrada?pas=dial`, `embat-${p.CallSid}`, zones.map((z) => z.name)));
  } catch (e) { return twilioError(e); }
}
