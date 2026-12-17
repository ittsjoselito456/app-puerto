import { NextResponse } from "next/server";
import { HttpError, agentRoute } from "@/lib/api";
import { ingestRaw } from "@/lib/inbox";

/**
 * Entrada principal dels fills (agents d'IA). La validació la fa la barrera (lib/barrier.ts), no el router:
 * així es poden comptar els intents i, si cal, passar l'informe al SAC.
 */
export const POST = agentRoute({}, async ({ req, s, key }) => {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new HttpError(400, "El cos de la petició no és un JSON vàlid"); }
  const r = await ingestRaw(s, raw, key);
  if (!("item" in r)) {
    const first = r.issues[0];
    return NextResponse.json({
      error: `Revisa el camp «${first?.path || "cos"}»: ${first?.message}. Et queden ${r.retriesLeft} ${r.retriesLeft === 1 ? "intent" : "intents"}; després passarà al SAC.`,
      issues: r.issues, attempt: r.attempt, retriesLeft: r.retriesLeft,
    }, { status: 422 });
  }
  const { item, repeated, status } = r;
  return NextResponse.json({
    id: item._id, status: item.status, repeated, missing: item.missing, possibleDuplicates: item.duplicates, incidentId: item.incidentId,
    decision: item.proposal?.action ?? null, reasons: item.proposal?.reasons ?? [], similar: item.similar ?? [],
    validation: item.validation ?? null, ...(status === 202 ? { sac: true, message: "No ha passat la validació després dels reintents: el revisarà el SAC" } : {}),
  }, { status });
});
/** Estat dels informes que ha enviat aquesta clau. Serveix per mesurar l'encert del fill. */
export const GET = agentRoute({}, async ({ s, key }) =>
  s.inbox.find({ keyId: key._id }, { projection: { externalId: 1, status: 1, incidentId: 1, createdAt: 1, reviewedAt: 1, reviewedBy: 1, "proposal.action": 1, "validation.ok": 1 } }).sort({ createdAt: -1 }).limit(100).toArray());
