import "server-only";
import { z } from "zod";
import { HttpError, audit, notFound } from "./api";
import { publish } from "./bus";
import type { Store } from "./db";
import { can } from "./domain";
import { aiEnabled, extractWithAI } from "./fill-ia";
import { extractFromSpeech } from "./fill-trucada";
import { ingestRaw } from "./inbox";
import { createIncident, impactSchema, phenomenonSchema } from "./incidents";
import { runPare } from "./pare";
import { MAX_RETRIES } from "./pare-rules";
import { reportSchema, type Issue } from "./schemas";
import { maskPhone, readTranscription, type CallConfig } from "./twilio";
import type { ApiKey, Call, SessionUser } from "./types";

/**
 * FILL TRUCADA: trucades al número del port (Twilio) transcrites en directe. Només es transcriu la veu de qui truca.
 * Mentre parla, el SAC veu el text i el que se n'extreu; en penjar, l'informe passa per la barrera i el pare.
 */
export function callConfig(): CallConfig {
  const e = process.env;
  return {
    lang: e.TWILIO_STT_LANG || "es-ES", engine: e.TWILIO_STT_ENGINE || "google", model: e.TWILIO_STT_MODEL || "telephony",
    sayLang: e.TWILIO_SAY_LANG || e.TWILIO_STT_LANG || "es-ES", voice: e.TWILIO_SAY_VOICE || undefined, forwardTo: e.TWILIO_FORWARD_TO || null,
  };
}
export const callsConfigured = () => !!process.env.TWILIO_AUTH_TOKEN;

/** Clau virtual del fill: els seus informes es compten i s'identifiquen com els de qualsevol altre agent. */
const FILL: ApiKey = { _id: "fill-trucada", name: "Fill trucada", prefix: "", hash: "", createdAt: new Date(0), createdBy: "Embat", lastUsedAt: null, calls: 0, revokedAt: null };
const text = (c: Pick<Call, "segments">) => [...c.segments].sort((a, b) => a.seq - b.seq).map((x) => x.text).join(" ").trim();

const fresh = (p: Record<string, string>) => ({
  caller: (p.From || "").slice(0, 40), to: (p.To || "").slice(0, 40), status: "en_curs" as const, startedAt: new Date(), endedAt: null, lang: callConfig().lang,
  error: "", suggestion: null, extractedBy: null, incidentId: null, inboxId: null, purgedAt: null,
});
export async function startCall(s: Store, p: Record<string, string>) {
  await s.calls.updateOne({ _id: p.CallSid }, { $setOnInsert: { ...fresh(p), segments: [], partial: "" } }, { upsert: true });
  publish({ topic: "trucades", id: p.CallSid, nova: true });
}

/** Esdeveniments de Twilio Real-Time Transcription (statusCallbackUrl). */
export async function onTranscription(s: Store, p: Record<string, string>): Promise<"fi" | null> {
  const sid = p.CallSid;
  if (!sid) throw new HttpError(422, "Falta CallSid");
  switch (p.TranscriptionEvent) {
    case "transcription-started":
      await s.calls.updateOne({ _id: sid }, { $set: { lang: p.LanguageCode || callConfig().lang } });
      return null;
    case "transcription-content": {
      if (p.Track && p.Track !== "inbound_track") return null; // només la veu de qui truca
      const { text: t, confidence } = readTranscription(p.TranscriptionData);
      if (!t) return null;
      if (p.Final !== "true") {
        await s.calls.updateOne({ _id: sid, status: "en_curs" }, { $set: { partial: t }, $setOnInsert: { ...fresh(p), segments: [] } }, { upsert: true });
      } else {
        // Si Twilio avisa abans que hagi arribat la trucada (l'ordre no està garantit), es crea igualment
        const c = await s.calls.findOneAndUpdate({ _id: sid }, {
          $set: { partial: "" }, $setOnInsert: fresh(p),
          $push: { segments: { seq: Number(p.SequenceId) || Date.now(), text: t, confidence, at: new Date(p.Timestamp || Date.now()) } },
        }, { upsert: true, returnDocument: "after" });
        if (c) {
          // El formulari del SAC es va omplint mentre parla (per regles: ràpid i sense cost)
          const zones = await s.zones.find({}, { projection: { name: 1 } }).toArray();
          await s.calls.updateOne({ _id: sid }, { $set: { suggestion: extractFromSpeech(text(c), zones), extractedBy: "regles" } });
        }
      }
      publish({ topic: "trucades", id: sid });
      return null;
    }
    case "transcription-error":
      await s.calls.updateOne({ _id: sid }, { $set: { error: `${p.TranscriptionErrorCode ?? ""} ${p.TranscriptionError ?? "Error de transcripció"}`.trim().slice(0, 300) } });
      publish({ topic: "trucades", id: sid });
      return null;
    case "transcription-stopped":
      return "fi";
    default:
      return null;
  }
}

/**
 * En penjar. Si el SAC ja ha creat la incidència durant la trucada, només s'hi anota. Si no, el fill (amb IA si n'hi ha,
 * o per regles) fa l'informe i l'envia a la barrera; si no la passa, se li torna amb els errors (màxim 2 vegades).
 */
export async function finishCall(s: Store, sid: string) {
  const c = await s.calls.findOneAndUpdate({ _id: sid, status: "en_curs" }, { $set: { status: "acabada", endedAt: new Date(), partial: "" } }, { returnDocument: "after" });
  if (!c) return null; // ja s'havia tancat (Twilio pot avisar dues vegades)
  const said = text(c);
  if (c.incidentId) {
    await s.incidents.updateOne({ _id: c.incidentId }, { $push: { timeline: { at: new Date(), by: "Fill trucada", kind: "sistema", text: `Trucada acabada. La transcripció completa és a Trucades (${sid}) fins que s'esborri per privacitat.` } } });
  } else if (said.length >= 3) {
    const zones = await s.zones.find({}, { projection: { name: 1 } }).toArray();
    const rules = extractFromSpeech(said, zones);
    let issues: Issue[] | null = null;
    for (let i = 0; i <= MAX_RETRIES; i++) {
      const ai = aiEnabled() ? await extractWithAI(said, zones, issues) : null;
      const fields = ai ?? { description: rules.description, confidence: rules.confidence, danger: rules.danger, blocks: rules.blocks, ...(rules.impact ? { impact: rules.impact } : {}), ...(rules.zoneId ? { zoneId: rules.zoneId } : {}), ...(rules.phenomenon ? { phenomenon: rules.phenomenon } : {}) };
      const r = await ingestRaw(s, {
        ...fields, externalId: `trucada-${sid}`, agent: "Fill trucada", channel: "telefon", receivedAt: new Date(c.startedAt).toISOString(),
        rawText: said.slice(0, 20000), sources: [`trucada:${sid}`],
      }, FILL);
      if ("item" in r) {
        await s.calls.updateOne({ _id: sid }, { $set: { inboxId: r.item._id, incidentId: r.item.incidentId, extractedBy: ai ? "ia" : "regles" } });
        break;
      }
      issues = r.issues;
    }
  }
  publish({ topic: "trucades", id: sid });
  return s.calls.findOne({ _id: sid });
}

/** El SAC crea la incidència mentre parla, amb el que ha anat sortint. El número de qui truca va a les dades personals, a part. */
export const fromCallSchema = z.object({
  impact: impactSchema, zoneId: z.string().trim().min(1, "Tria la zona").max(60), description: z.string().trim().min(3, "Escriu què passa").max(2000),
  place: z.string().trim().max(160).default(""), danger: z.boolean().default(false), blocks: z.boolean().default(false), phenomenon: phenomenonSchema.nullish(),
});
export async function incidentFromCall(s: Store, user: SessionUser, sid: string, b: z.infer<typeof fromCallSchema>) {
  const c = await s.calls.findOne({ _id: sid });
  if (!c) throw notFound("No s'ha trobat la trucada");
  if (c.incidentId) throw new HttpError(409, `Aquesta trucada ja té la incidència ${c.incidentId}`);
  const inc = await createIncident(s, reportSchema.parse({ ...b, reporter: { kind: "ciutadania", name: "", contact: c.caller, lang: c.lang.slice(0, 2) } }), { channel: "telefon", by: user.name, receivedAt: c.startedAt });
  await s.calls.updateOne({ _id: sid }, { $set: { incidentId: inc._id } });
  await audit(s, user, "incidencia.crea", inc._id, `Trucada ${sid}`);
  const pare = await runPare(s, inc._id).catch((e) => { console.error("[pare]", e); return null; });
  publish({ topic: "trucades", id: sid });
  return { _id: inc._id, pare };
}

export async function callsOverview(s: Store, user: SessionUser) {
  const list = await s.calls.find({ $or: [{ status: "en_curs" }, { startedAt: { $gt: new Date(Date.now() - 7 * 24 * 3600_000) } }] }).sort({ startedAt: -1 }).limit(40).toArray();
  const personal = can(user.role, "dadesPersonals");
  return list.map((c) => ({ ...c, caller: personal ? c.caller : maskPhone(c.caller) }));
}

/** Trucades penjades fa més de `days` dies: s'esborra el número i el que es va dir (RGPD). */
export async function purgeCalls(s: Store, days: number) {
  const limit = new Date(Date.now() - days * 24 * 3600_000);
  const r = await s.calls.updateMany({ status: "acabada", endedAt: { $lt: limit }, purgedAt: null }, { $set: { caller: "", segments: [], partial: "", suggestion: null, purgedAt: new Date() } });
  return r.modifiedCount;
}
