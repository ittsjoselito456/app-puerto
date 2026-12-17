import type { NextRequest } from "next/server";
import { finishCall, onTranscription } from "@/lib/calls";
import { store } from "@/lib/db";
import { later } from "@/lib/later";
import { twilioError, twilioParams } from "@/lib/twilio-route";

/** En penjar, el fill pot consultar el model d'IA fins a tres vegades (barrera): cal temps a Vercel. */
export const maxDuration = 60;

/** Twilio Real-Time Transcription: cada frase de qui truca arriba aquí mentre parla. */
export async function POST(req: NextRequest) {
  try {
    const p = await twilioParams(req);
    const s = await store();
    // En acabar, l'informe es fa en segon pla: Twilio ha de rebre la resposta de seguida
    if ((await onTranscription(s, p)) === "fi") later(() => finishCall(s, p.CallSid));
    return new Response(null, { status: 204 });
  } catch (e) { return twilioError(e); }
}
