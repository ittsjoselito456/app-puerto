import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError, audit, notFound } from "./api";
import { barrier } from "./barrier";
import { publish } from "./bus";
import { getSettings, type Store } from "./db";
import { IMPACTS, type ChannelId, type Severity } from "./domain";
import { applyAction, createIncident, impactSchema, nearestZone, phenomenonSchema, severitySchema } from "./incidents";
import { PARE, candidatesFor, runPare } from "./pare";
import { inboxProposal, mergeDecision } from "./pare-rules";
import { ingestSchema, type IngestInput, type Issue } from "./schemas";
import { comparableText } from "./similarity";
import type { ApiKey, InboxItem, InboxPayload, SessionUser } from "./types";

export { ingestSchema, type IngestInput };
const text = (n: number) => z.string().trim().max(n);

export interface IngestResult { item: InboxItem; repeated: boolean; status: 200 | 201 | 202 | 422; issues?: Issue[]; attempt?: number; retriesLeft?: number }

/** Entrada dels fills: barrera de protecció -> pare -> (només si és dubtós) SAC. */
export async function ingestRaw(s: Store, raw: unknown, key: ApiKey | null, example = false): Promise<IngestResult | { status: 422; issues: Issue[]; attempt: number; retriesLeft: number }> {
  const ext = raw && typeof raw === "object" && typeof (raw as { externalId?: unknown }).externalId === "string" ? (raw as { externalId: string }).externalId.trim() : "";
  if (key && ext) {
    const prev = await s.inbox.findOne({ keyId: key._id, externalId: ext });
    if (prev) return { item: prev, repeated: true, status: 200 };
  }
  const b = await barrier(s, raw, key);
  if (!b.pass && !b.toSac) return { status: 422, issues: b.issues, attempt: b.attempt, retriesLeft: b.retriesLeft };
  const validation = b.pass ? { ok: true, attempts: b.attempts, issues: [] } : { ok: false, attempts: b.attempts, issues: b.issues };
  const item = await ingest(s, b.data, key, example, validation);
  return { item, repeated: false, status: b.pass ? 201 : 202 };
}

export async function ingest(s: Store, b: IngestInput, key: ApiKey | null, example = false, validation: NonNullable<InboxItem["validation"]> = { ok: true, attempts: 1, issues: [] }) {
  const zones = await s.zones.find().toArray();
  let zone = zones.find((x) => x._id === b.zoneId) ?? null;
  if (!zone && b.lat != null && b.lon != null) zone = nearestZone(zones, b.lon, b.lat)?.zone ?? null;
  const lat = b.lat ?? zone?.lat ?? null, lon = b.lon ?? zone?.lon ?? null;
  const impact = b.impact ?? "altres";
  const missing = [!b.impact && "tipus d'impacte", !zone && "ubicació", !b.severity && "severitat", !b.occurredAt && "hora"].filter((x): x is string => !!x);
  const payload: InboxPayload = {
    title: b.title || `${IMPACTS[impact].label}${zone ? ` · ${zone.name}` : ""}`, description: b.description, impact,
    phenomenon: b.phenomenon ?? null, zoneId: zone?._id ?? null, lat, lon, place: b.place, severity: (b.severity ?? null) as Severity | null,
    danger: b.danger, blocks: b.blocks, occurredAt: b.occurredAt ?? null, econ: b.econ ?? null, params: b.params,
  };
  // El pare mira si ja el tenim: zona + temps + tipus i, després, similitud del text
  const similar = b.impact && zone && lat != null && lon != null
    ? await candidatesFor(s, { impact, zoneId: zone._id, lon, lat, at: b.occurredAt ? new Date(b.occurredAt) : new Date(), text: comparableText(b) })
    : [];
  const st = await getSettings(s);
  const proposal = inboxProposal({ valid: validation.ok, impact: !!b.impact, zone: !!zone, confidence: b.confidence, minConfidence: st.aiMinConfidence, merge: mergeDecision(similar) });
  const item: InboxItem = {
    _id: randomUUID(), status: "pendent", agent: b.agent || key?.name || "Agent", keyId: key?._id ?? null, confidence: b.confidence,
    rawText: b.rawText, externalId: b.externalId ?? null, documentId: b.documentId ?? null, payload, photos: [], missing,
    duplicates: similar.map((d) => d.id), createdAt: new Date(), reviewedBy: null, reviewedAt: null, incidentId: null, example,
    channel: b.channel ?? null, receivedAt: b.receivedAt ? new Date(b.receivedAt) : null, sources: b.sources ?? [], validation, similar, proposal,
  };
  await s.inbox.insertOne(item);
  if (b.documentId) await s.documents.updateOne({ _id: b.documentId }, { $inc: { results: 1 } });
  publish({ topic: "safata", id: item._id, nova: true });

  // El pare decideix sol els casos clars; els dubtosos (amb motius) es queden per al SAC
  if (st.aiAutoAccept && !example && proposal.action !== "revisar") return accept(s, PARE.name, item._id, {}, { byPare: true });
  return item;
}

export const acceptSchema = z.object({
  title: text(120).optional(), description: text(2000).optional(), impact: impactSchema.optional(), phenomenon: phenomenonSchema.nullable().optional(),
  zoneId: text(60).optional(), severity: severitySchema.optional(), danger: z.boolean().optional(), blocks: z.boolean().optional(),
});
/**
 * Converteix l'informe en incidència. `mergeInto`: el SAC decideix que és el mateix que una incidència oberta
 * (es crea igualment, per no perdre res, i es fusiona amb l'altra). Quan decideix una persona, el pare ja no torna a fusionar.
 */
export async function accept(s: Store, user: SessionUser | string, id: string, edit: z.infer<typeof acceptSchema>, opts: { mergeInto?: string | null; byPare?: boolean } = {}) {
  const it = await s.inbox.findOne({ _id: id });
  if (!it) throw notFound("No s'ha trobat l'informe");
  if (it.status !== "pendent") throw new HttpError(409, "Aquest informe ja s'ha revisat");
  const pl = { ...it.payload, ...edit };
  if (!pl.zoneId) throw new HttpError(422, "Tria la zona abans d'acceptar-lo");
  if (opts.mergeInto && !(await s.incidents.findOne({ _id: opts.mergeInto, status: { $nin: ["descartada"] } }))) throw new HttpError(422, `No es pot fusionar: ${opts.mergeInto} no existeix o està descartada`);
  const moved = edit.zoneId && edit.zoneId !== it.payload.zoneId; // si canvia la zona, el punt antic ja no val
  const by = typeof user === "string" ? user : user.name;
  const inc = await createIncident(s, {
    impact: pl.impact, lat: moved ? null : pl.lat, lon: moved ? null : pl.lon, zoneId: pl.zoneId, place: pl.place, title: pl.title, description: pl.description,
    danger: pl.danger, blocks: pl.blocks, phenomenon: pl.phenomenon, severity: pl.severity, eventId: null,
    occurredAt: pl.occurredAt ? new Date(pl.occurredAt) : null, reporter: { kind: "agent_ia", name: "", contact: "", lang: "ca" },
  }, {
    channel: (it.channel ?? "agent_ia") as ChannelId, by: it.agent, econ: pl.econ ?? undefined, receivedAt: it.receivedAt ?? null,
    ai: { agent: it.agent, confidence: it.confidence, inboxId: id, sources: it.sources ?? [] },
    photos: it.photos.map((fid) => ({ id: fid, name: "Foto de l'agent", by: it.agent, at: new Date(), stage: "inicial" as const })),
  });
  const r = await s.inbox.findOneAndUpdate({ _id: id }, { $set: { status: "acceptada", reviewedBy: by, reviewedAt: new Date(), incidentId: inc._id, payload: pl } }, { returnDocument: "after" });
  if (opts.mergeInto) {
    await applyAction(s, typeof user === "string" ? PARE : user, inc._id, { action: "fusiona", into: opts.mergeInto });
  } else {
    await runPare(s, inc._id, { skipMerge: !opts.byPare, reported: pl.params }).catch((e) => console.error("[pare]", inc._id, e));
  }
  await audit(s, user, opts.byPare ? "pare.accepta" : "safata.accepta", id, inc._id);
  publish({ topic: "safata", id });
  return r!;
}
export async function reject(s: Store, user: SessionUser, id: string) {
  const r = await s.inbox.findOneAndUpdate({ _id: id, status: "pendent" }, { $set: { status: "rebutjada", reviewedBy: user.name, reviewedAt: new Date() } }, { returnDocument: "after" });
  if (!r) throw new HttpError(409, "Aquest informe ja s'ha revisat");
  await audit(s, user, "safata.rebutja", id);
  publish({ topic: "safata", id });
  return r;
}
