/**
 * Simulador de trucada: fa el mateix que Twilio quan algú truca al número del port (webhook de veu, transcripció
 * en directe frase a frase i final de la trucada), amb la mateixa firma. Serveix per provar el FILL TRUCADA sense telèfon.
 *
 *   node scripts/simula-trucada.mjs http://localhost:3000 EL_TEU_TWILIO_AUTH_TOKEN [ca|es]
 *
 * L'adreça ha de ser la mateixa que PUBLIC_URL (Twilio signa amb l'URL exacta). Obre «Trucades en directe» al tauler abans.
 */
import { createHmac, randomBytes } from "node:crypto";

const [base0 = "http://localhost:3000", token = process.env.TWILIO_AUTH_TOKEN, lang = "ca"] = process.argv.slice(2);
if (!token) { console.error("Falta el TWILIO_AUTH_TOKEN (el mateix que té l'aplicació)."); process.exit(1); }
const base = base0.replace(/\/$/, "");
const sign = (url, p) => createHmac("sha1", token).update(url + Object.keys(p).sort().map((k) => k + p[k]).join("")).digest("base64");
async function post(path, p) {
  const url = base + path;
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sign(url, p) }, body: new URLSearchParams(p) });
  const text = await r.text();
  if (r.status >= 300) throw new Error(`${path}: ${r.status} ${text}`);
  return text;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CallSid = `CA${randomBytes(16).toString("hex")}`, AccountSid = "AC00000000000000000000000000000000", TranscriptionSid = `GT${randomBytes(16).toString("hex")}`;
const frases = lang === "es"
  ? ["Hola, buenas tardes.", "Llamo desde el muelle de Levante.", "Se me ha caído una grúa encima del techo del camión.", "El camión ha quedado aplastado y corta el paso.", "No hay heridos, pero que venga alguien rápido."]
  : ["Hola, bona tarda.", "Truco des del moll de Llevant.", "M'ha caigut una grua a sobre del sostre del camió.", "El camió ha quedat aixafat i talla el pas.", "No hi ha ferits, però que vingui algú de seguida."];

console.log(`Trucada ${CallSid}`);
const twiml = await post("/api/telefon/entrada", { AccountSid, CallSid, From: "+34645826177", To: "+34977000000", CallStatus: "ringing", Direction: "inbound" });
console.log(`Resposta de l'aplicació (TwiML):\n${twiml}\n`);
let seq = 1;
const ev = (TranscriptionEvent, extra = {}) => post("/api/telefon/transcripcio", { AccountSid, CallSid, TranscriptionSid, Timestamp: new Date().toISOString(), SequenceId: String(seq++), TranscriptionEvent, ...extra });
await ev("transcription-started", { LanguageCode: lang === "es" ? "es-ES" : "ca-ES", TranscriptionEngine: "google", Track: "inbound_track" });
for (const f of frases) {
  const words = f.split(" ");
  // Primer arriben resultats parcials (com a la pantalla), després la frase definitiva
  for (let i = 2; i < words.length; i += 3) {
    await ev("transcription-content", { Track: "inbound_track", Final: "false", TranscriptionData: JSON.stringify({ transcript: words.slice(0, i).join(" "), confidence: 0.6 }) });
    await wait(450);
  }
  await ev("transcription-content", { Track: "inbound_track", Final: "true", TranscriptionData: JSON.stringify({ transcript: f, confidence: 0.92 }) });
  console.log(`  «${f}»`);
  await wait(900);
}
await ev("transcription-stopped");
await post("/api/telefon/estat", { AccountSid, CallSid, CallStatus: "completed", CallDuration: "34" });
console.log(`\nTrucada acabada. En uns segons, l'informe serà a la safata o ja serà una incidència: ${base}/trucades`);
