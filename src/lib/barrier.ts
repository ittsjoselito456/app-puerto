import "server-only";
import { randomUUID } from "node:crypto";
import { sha256 } from "./auth";
import type { Store } from "./db";
import { MAX_RETRIES } from "./pare-rules";
import { ingestSchema, issuesOf, salvage, type IngestInput, type Issue } from "./schemas";
import type { ApiKey } from "./types";

/**
 * Barrera de protecció (codi, no IA). Valida l'informe d'un fill amb l'esquema comú:
 *   - si és vàlid, passa al pare;
 *   - si no, es torna al fill amb els errors, com a màxim MAX_RETRIES (2) vegades;
 *   - si continua fallant, passa a la Safata perquè el revisi el SAC, amb el que s'hagi pogut rescatar.
 * Per comptar els intents cal que el fill repeteixi el mateix `externalId` (o, si no en té, el mateix `rawText`).
 */
export type BarrierResult =
  | { pass: true; data: IngestInput; attempts: number }
  | { pass: false; toSac: false; issues: Issue[]; attempt: number; retriesLeft: number }
  | { pass: false; toSac: true; issues: Issue[]; attempts: number; data: IngestInput; dropped: string[] };

function refOf(raw: unknown) {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (typeof o.externalId === "string" && o.externalId.trim()) return `ext:${o.externalId.trim().slice(0, 120)}`;
  const t = typeof o.rawText === "string" && o.rawText.trim() ? o.rawText : typeof o.description === "string" ? o.description : "";
  return t.trim() ? `txt:${sha256(t.trim())}` : null;
}

/** El que l'esquema no pot saber sol: que la zona i el document existeixin. */
async function catalogIssues(s: Store, b: IngestInput): Promise<Issue[]> {
  const out: Issue[] = [];
  if (b.zoneId && !(await s.zones.findOne({ _id: b.zoneId }, { projection: { _id: 1 } }))) out.push({ path: "zoneId", message: `La zona «${b.zoneId}» no és a la llista tancada. Consulta /api/v1/cataleg.` });
  if (b.documentId && !(await s.documents.findOne({ _id: b.documentId }, { projection: { _id: 1 } }))) out.push({ path: "documentId", message: "Aquest document no existeix" });
  return out;
}

export async function barrier(s: Store, raw: unknown, key: ApiKey | null): Promise<BarrierResult> {
  const parsed = ingestSchema.safeParse(raw);
  const issues = parsed.success ? await catalogIssues(s, parsed.data) : issuesOf(parsed.error);
  const ref = key ? refOf(raw) : null;
  if (!issues.length) {
    const prev = ref ? await s.attempts.findOneAndDelete({ keyId: key!._id, ref }) : null;
    return { pass: true, data: parsed.data!, attempts: (prev?.attempts ?? 0) + 1 };
  }
  // Sense clau ni referència no es poden comptar els intents: sempre torna al fill
  if (!key || !ref) return { pass: false, toSac: false, issues, attempt: 1, retriesLeft: MAX_RETRIES };
  const now = new Date();
  const rec = await s.attempts.findOneAndUpdate(
    { keyId: key._id, ref },
    { $inc: { attempts: 1 }, $set: { issues, last: now }, $setOnInsert: { _id: randomUUID(), first: now } },
    { upsert: true, returnDocument: "after" },
  );
  const n = rec?.attempts ?? 1;
  if (n <= MAX_RETRIES) return { pass: false, toSac: false, issues, attempt: n, retriesLeft: MAX_RETRIES + 1 - n };
  await s.attempts.deleteOne({ keyId: key._id, ref });
  const { data, dropped } = salvage(raw);
  // Una zona o un document que no existeixen tampoc es rescaten
  for (const i of issues) if (i.path === "zoneId" || i.path === "documentId") { delete (data as Partial<IngestInput>)[i.path]; dropped.push(i.path); }
  return { pass: false, toSac: true, issues, attempts: n, data, dropped: [...new Set(dropped)] };
}
