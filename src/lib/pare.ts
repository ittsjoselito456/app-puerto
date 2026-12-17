import "server-only";
import { HttpError } from "./api";
import { publish } from "./bus";
import { completeClimate } from "./climate";
import { getSettings, type Store } from "./db";
import { IMPACTS, OPEN_STATUSES, type ImpactId } from "./domain";
import { recordChanges } from "./history";
import { applyAction } from "./incidents";
import { later } from "./later";
import { linkAlerts } from "./mare";
import { EVENT_GAP_H, MERGE_RADIUS_M, MERGE_WINDOW_H, mergeDecision, pickEvent, type Candidate } from "./pare-rules";
import { comparableText, textSimilarity } from "./similarity";
import type { Incident, IncidentReview, SessionUser, TimelineEntry } from "./types";

/**
 * El pare: proposa i decideix. Passa per aquí tot el que entra, vingui del formulari, del telèfon,
 * del correu o d'un agent, i el SAC només hi intervé en els casos dubtosos.
 *   1. Completar clima (climate.ts): script, fonts fixes APT -> Puertos del Estado -> LoRa.
 *   2. Fusionar notificacions: zona + temps + tipus i, després, similitud del text.
 *   3. Agrupar en episodis: mateix fenomen i menys de 12 h. Només posa l'etiqueta.
 * Les regles (llindars i decisions) són a pare-rules.ts.
 */
export const PARE: SessionUser = { _id: "pare", name: "Embat (pare)", email: "", role: "coordinacio", orgId: "sac" };
const H = 3600_000;

/** Pas 2, filtres + similitud: avisos oberts del mateix tipus, a la mateixa zona o a menys de 150 m, i a menys de 24 h. */
export async function candidatesFor(s: Store, x: { impact: ImpactId; zoneId: string; lon: number; lat: number; at: Date; text: string; except?: string }): Promise<Candidate[]> {
  const base = {
    ...(x.except ? { _id: { $ne: x.except } } : {}), impact: x.impact, status: { $in: OPEN_STATUSES },
    createdAt: { $gt: new Date(+x.at - MERGE_WINDOW_H * H), $lt: new Date(+x.at + MERGE_WINDOW_H * H) },
  };
  const proj = { projection: { title: 1, description: 1, place: 1, zoneId: 1, impact: 1 } };
  const [sameZone, near, zones] = await Promise.all([
    s.incidents.find({ ...base, zoneId: x.zoneId }, proj).limit(20).toArray(),
    s.incidents.find({ ...base, loc: { $near: { $geometry: { type: "Point", coordinates: [x.lon, x.lat] }, $maxDistance: MERGE_RADIUS_M } } }, proj).limit(20).toArray(),
    s.zones.find({}, { projection: { name: 1 } }).toArray(),
  ]);
  const zoneName = new Map(zones.map((z) => [z._id, z.name]));
  const all = new Map([...sameZone, ...near].map((i) => [i._id, i]));
  return [...all.values()].map((i) => ({ id: i._id, sim: textSimilarity(x.text, comparableText(i, `${IMPACTS[i.impact].label} · ${zoneName.get(i.zoneId)}`)) }));
}

export async function incidentText(s: Store, i: Pick<Incident, "title" | "description" | "place" | "impact" | "zoneId">) {
  const zone = await s.zones.findOne({ _id: i.zoneId }, { projection: { name: 1 } });
  return comparableText(i, `${IMPACTS[i.impact].label} · ${zone?.name}`);
}

export interface PareResult { merged: string | null; eventId: string | null; review: IncidentReview | null; alerts: string[] }

/**
 * Aplica els passos del pare a una incidència acabada de registrar.
 * `skipMerge`: el SAC ja ha decidit que és un impacte nou. `reported`: paràmetres climàtics que diu el text.
 */
export async function runPare(s: Store, id: string, opts: { skipMerge?: boolean; reported?: Record<string, string> } = {}): Promise<PareResult | null> {
  const i = await s.incidents.findOne({ _id: id });
  if (!i) return null;
  const settings = await getSettings(s);
  const now = new Date(), by = PARE.name;
  const log: TimelineEntry[] = [];
  const say = (text: string) => log.push({ at: now, by, kind: "sistema", text });
  const review: IncidentReview = { duplicates: [], event: null };

  // ---- Pas 2 · Fusionar notificacions
  if (!opts.skipMerge) {
    const [lon, lat] = i.loc.coordinates;
    const cands = await candidatesFor(s, { impact: i.impact, zoneId: i.zoneId, lon, lat, at: i.createdAt, text: await incidentText(s, i), except: i._id });
    const d = mergeDecision(cands);
    if (d.verdict === "fusiona" && settings.aiAutoAccept) {
      const sim = cands.find((c) => c.id === d.into)!.sim!;
      try {
        await applyAction(s, PARE, id, { action: "fusiona", into: d.into! });
        await s.incidents.updateOne({ _id: id }, { $push: { timeline: { at: now, by, kind: "sistema", text: `Fusió automàtica: el text coincideix un ${Math.round(sim * 100)} % amb ${d.into}, del mateix tipus i a la mateixa zona` } } });
        return { merged: d.into, eventId: null, review: null, alerts: [] };
      } catch (e) {
        if (!(e instanceof HttpError)) throw e; // l'altra ja no està oberta: ho decideix el SAC
        review.duplicates = [{ id: d.into!, sim }];
      }
    } else if (d.verdict === "fusiona") review.duplicates = [{ id: d.into!, sim: cands.find((c) => c.id === d.into)!.sim }];
    else review.duplicates = d.review;
    if (review.duplicates.length) {
      const t = review.duplicates[0];
      say(`Per revisar: ${t.sim == null ? `hi ha avisos del mateix tipus a la zona (${review.duplicates.map((x) => x.id).join(", ")}) i no hi ha prou text per comparar-los` : `s'assembla un ${Math.round(t.sim * 100)} % a ${t.id}`}. Decideix el SAC.`);
    }
  }

  // ---- Pas 3 · Agrupar en episodis (només si no l'ha triat una persona)
  let eventId = i.eventId, phenomenon = i.phenomenon;
  if (!eventId) {
    const events = await s.events.find({
      start: { $lte: new Date(+i.createdAt + EVENT_GAP_H * H) },
      $or: [{ end: null }, { end: { $gte: new Date(+i.createdAt - EVENT_GAP_H * H) } }],
    }, { projection: { phenomenon: 1, start: 1, end: 1 } }).toArray();
    const g = pickEvent(events, i.createdAt, i.phenomenon, now);
    eventId = g.eventId; phenomenon = g.phenomenon; review.event = g.review;
    if (g.eventId && !g.review) say(`Agrupada a l'episodi ${g.eventId}: mateix fenomen i a menys de ${EVENT_GAP_H} h`);
    if (g.review) say(`Episodi per revisar: ${g.review.reason}`);
  }
  const hasReview = review.duplicates.length > 0 || !!review.event;
  const set = { eventId, phenomenon, review: hasReview ? review : null };
  await s.incidents.updateOne({ _id: id }, { $set: set, ...(log.length ? { $push: { timeline: { $each: log } } } : {}) });
  await recordChanges(s, by, "incidencia", id, i, { eventId, phenomenon });

  // ---- Alertes de la mare: si n'hi havia una que ho preveia, queda confirmada
  const alerts = await linkAlerts(s, { ...i, phenomenon });

  // ---- Pas 1 · Completar clima. Pot consultar fonts externes, així que no fa esperar qui avisa.
  later(() => completeClimate(s, id, opts.reported));
  publish({ topic: "incidencies", id });
  return { merged: null, eventId, review: set.review, alerts };
}
