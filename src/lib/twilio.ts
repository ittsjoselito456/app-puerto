/**
 * Integració amb Twilio per a les trucades (FILL TRUCADA). Funcions pures: firma dels webhooks i TwiML.
 * La transcripció en directe la fa Twilio (Real-Time Transcription) i arriba per HTTP: funciona a Vercel,
 * sense WebSockets ni servidor de veu propi.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** X-Twilio-Signature: HMAC-SHA1 (clau = Auth Token) de l'URL exacta + paràmetres ordenats (nom i valor, sense separadors), en base64. */
export function twilioSignature(url: string, params: Record<string, string>, token: string) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return createHmac("sha1", token).update(data, "utf8").digest("base64");
}

/** Prova les URL possibles (la pública configurada i la que veu el servidor) perquè un proxy no faci fallar la comprovació. */
export function validTwilio(signature: string | null, urls: string[], params: Record<string, string>, token: string) {
  if (!signature) return false;
  const got = Buffer.from(signature);
  return [...new Set(urls)].some((u) => {
    const exp = Buffer.from(twilioSignature(u, params, token));
    return exp.length === got.length && timingSafeEqual(exp, got);
  });
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
const say = (text: string, lang: string, voice?: string) => `<Say language="${esc(lang)}"${voice ? ` voice="${esc(voice)}"` : ""}>${esc(text)}</Say>`;

export interface CallConfig {
  /** Idioma de la transcripció (BCP-47). Català: ca-ES amb el model chirp_3 de Google. */
  lang: string; engine: string; model: string;
  /** Veu i idioma de les locucions. */
  sayLang: string; voice?: string;
  /** Telèfon del SAC on es passa la trucada (E.164). Sense, la línia recull l'avís sola. */
  forwardTo?: string | null;
}

export function texts(sayLang: string) {
  const ca = sayLang.toLowerCase().startsWith("ca");
  return ca
    ? { greeting: "Port de Tarragona. Per gestionar el seu avís, aquesta trucada es transcriu automàticament.", prompt: "Expliqui què passa i on és. Quan acabi, pot penjar.", busy: "Ara no el podem atendre. Expliqui què passa i on és, i penji quan acabi.", thanks: "Gràcies. Hem rebut el seu avís." }
    : { greeting: "Puerto de Tarragona. Para gestionar su aviso, esta llamada se transcribe automáticamente.", prompt: "Explique qué pasa y dónde es. Cuando termine, puede colgar.", busy: "Ahora no podemos atenderle. Explique qué pasa y dónde es, y cuelgue cuando termine.", thanks: "Gracias. Hemos recibido su aviso." };
}

/** Resposta a una trucada entrant: avís legal, transcripció de la veu de qui truca i pas al SAC (o recollida automàtica). */
export function incomingTwiml(c: CallConfig, callbackUrl: string, dialActionUrl: string, name: string, hints: string[]) {
  const t = texts(c.sayLang);
  const h = hints.map((x) => x.replace(/,/g, " ").slice(0, 100)).slice(0, 500).join(",");
  const transcription = `<Start><Transcription name="${esc(name)}" statusCallbackUrl="${esc(callbackUrl)}" track="inbound_track" languageCode="${esc(c.lang)}" transcriptionEngine="${esc(c.engine)}" speechModel="${esc(c.model)}" partialResults="true"${h ? ` hints="${esc(h)}"` : ""}/></Start>`;
  const rest = c.forwardTo
    ? `<Dial action="${esc(dialActionUrl)}" timeout="25" answerOnBridge="true">${esc(c.forwardTo)}</Dial>`
    : `${say(t.prompt, c.sayLang, c.voice)}<Pause length="120"/>${say(t.thanks, c.sayLang, c.voice)}`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${say(t.greeting, c.sayLang, c.voice)}${transcription}${rest}</Response>`;
}

/** Quan acaba el <Dial>: si el SAC ha parlat amb qui truca, es penja; si no ha contestat, es recull l'avís igualment. */
export function afterDialTwiml(c: CallConfig, dialStatus: string) {
  const t = texts(c.sayLang);
  return dialStatus === "completed"
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response>${say(t.busy, c.sayLang, c.voice)}<Pause length="120"/>${say(t.thanks, c.sayLang, c.voice)}</Response>`;
}

/** TranscriptionData és un JSON en text: {"transcript": "...", "confidence": 0.93}. */
export function readTranscription(raw: string | undefined): { text: string; confidence: number | null } {
  try {
    const j = JSON.parse(raw ?? "{}") as { transcript?: unknown; confidence?: unknown };
    return { text: typeof j.transcript === "string" ? j.transcript.trim() : "", confidence: typeof j.confidence === "number" ? j.confidence : null };
  } catch { return { text: "", confidence: null }; }
}

/** Número de qui truca, escurçat per a qui no pot veure dades personals. */
export const maskPhone = (n: string) => (n.length > 4 ? `${"•".repeat(Math.max(0, n.length - 3))}${n.slice(-3)}` : n);
