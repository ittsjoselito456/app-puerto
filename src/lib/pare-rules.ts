/**
 * Regles del pare (agent orquestrador). Funcions pures: decideixen, no escriuen a la base de dades.
 * Els llindars són els de l'esquema del mòdul d'IA (docs/esquema-modul-ia.png).
 */
import { PHENOMENA, type PhenomenonId } from "./domain.ts";

/** Barrera: quantes vegades es torna l'informe al fill abans de passar-lo al SAC. */
export const MAX_RETRIES = 2;
/** Pas 2: per sobre, fusió automàtica; entre els dos, decideix el SAC; per sota, impacte nou. */
export const SIM_AUTO = 0.9;
export const SIM_REVIEW = 0.7;
/** Pas 2: filtres previs a la similitud (zona + temps + tipus). */
export const MERGE_WINDOW_H = 24;
export const MERGE_RADIUS_M = 150;
/** Pas 3: un impacte va a un episodi del mateix fenomen si passa com a molt 12 h abans o després. */
export const EVENT_GAP_H = 12;

const H = 3600_000;

// ---------------------------------------------------------------- Pas 2 · Fusionar notificacions
export interface Candidate { id: string; sim: number | null }
export interface MergeDecision { verdict: "fusiona" | "revisar" | "nou"; into: string | null; review: Candidate[] }

export function mergeDecision(cands: Candidate[]): MergeDecision {
  const scored = cands.filter((c) => c.sim != null).sort((a, b) => b.sim! - a.sim!);
  const top = scored[0];
  if (top && top.sim! > SIM_AUTO) return { verdict: "fusiona", into: top.id, review: [] };
  // Sense text per comparar, els filtres sols no basten per decidir: ho mira el SAC
  const review = cands.filter((c) => c.sim == null || c.sim >= SIM_REVIEW).sort((a, b) => (b.sim ?? 0) - (a.sim ?? 0));
  return review.length ? { verdict: "revisar", into: null, review } : { verdict: "nou", into: null, review: [] };
}

// ---------------------------------------------------------------- Pas 3 · Agrupar esdeveniments
export interface EventLite { _id: string; phenomenon: PhenomenonId; start: Date; end: Date | null }
export interface Grouping { eventId: string | null; phenomenon: PhenomenonId | null; review: { candidates: string[]; reason: string } | null }

const gap = (e: EventLite, at: Date, now: Date) => {
  const a = +e.start, b = +(e.end ?? now);
  return +at < a ? a - +at : +at > b ? +at - b : 0;
};

/** Només posa l'etiqueta de l'episodi. No fusiona tasques ni ordres. */
export function pickEvent(events: EventLite[], at: Date, phenomenon: PhenomenonId | null, now = new Date()): Grouping {
  const near = events.filter((e) => gap(e, at, now) <= EVENT_GAP_H * H).sort((a, b) => gap(a, at, now) - gap(b, at, now));
  const label = (p: PhenomenonId) => PHENOMENA[p].label.toLowerCase();
  if (!near.length) return { eventId: null, phenomenon, review: null };
  if (phenomenon) {
    const same = near.filter((e) => e.phenomenon === phenomenon);
    if (same.length === 1) return { eventId: same[0]._id, phenomenon, review: null };
    if (same.length > 1) return { eventId: same[0]._id, phenomenon, review: { candidates: same.map((e) => e._id), reason: `Hi ha ${same.length} episodis de ${label(phenomenon)} a menys de ${EVENT_GAP_H} h` } };
    return { eventId: null, phenomenon, review: { candidates: near.map((e) => e._id), reason: `L'avís diu ${label(phenomenon)}, però l'episodi proper és de ${label(near[0].phenomenon)}` } };
  }
  // Fenomen desconegut: si només hi ha un episodi a prop, l'avís n'hereta el fenomen
  if (near.length === 1) return { eventId: near[0]._id, phenomenon: near[0].phenomenon, review: null };
  return { eventId: near[0]._id, phenomenon: near[0].phenomenon, review: { candidates: near.map((e) => e._id), reason: `Hi ha ${near.length} episodis oberts i l'avís no diu el fenomen` } };
}

// ---------------------------------------------------------------- Informes dels fills
export interface InboxCheck { valid: boolean; impact: boolean; zone: boolean; confidence: number; minConfidence: number; merge: MergeDecision }
export interface Proposal { action: "nou" | "fusiona" | "revisar"; into: string | null; reasons: string[] }

/** El pare proposa i decideix; el SAC només intervé en els casos dubtosos (els que tenen motius). */
export function inboxProposal(c: InboxCheck): Proposal {
  const reasons: string[] = [];
  if (!c.valid) reasons.push("No ha passat la validació després dels reintents");
  if (!c.impact) reasons.push("Falta el tipus d'impacte");
  if (!c.zone) reasons.push("Falta la zona");
  if (c.confidence < c.minConfidence) reasons.push(`Confiança del ${Math.round(c.confidence * 100)} %, per sota del ${Math.round(c.minConfidence * 100)} %`);
  if (c.merge.verdict === "revisar") {
    const t = c.merge.review[0];
    reasons.push(t.sim == null ? `Hi ha avisos del mateix tipus a la zona (${c.merge.review.map((x) => x.id).join(", ")}) i no hi ha text per comparar` : `S'assembla un ${Math.round(t.sim * 100)} % a ${t.id}`);
  }
  if (reasons.length) return { action: "revisar", into: c.merge.into, reasons };
  return c.merge.verdict === "fusiona" ? { action: "fusiona", into: c.merge.into, reasons: [] } : { action: "nou", into: null, reasons: [] };
}
