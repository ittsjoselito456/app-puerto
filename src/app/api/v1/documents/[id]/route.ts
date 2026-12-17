import { z } from "zod";
import { HttpError, agentRoute, notFound } from "@/lib/api";
import { publish } from "@/lib/bus";
const body = z.object({ status: z.enum(["en_proces", "processat", "error"]), error: z.string().trim().max(500).default("") });
export const PATCH = agentRoute({ body }, async ({ s, params, key, body: b }) => {
  // Dos agents no poden agafar el mateix document (passada mitja hora, es torna a alliberar)
  const free = { $or: [{ status: { $ne: "en_proces" as const } }, { claimedBy: key.name }, { claimedAt: { $lt: new Date(Date.now() - 30 * 60_000) } }] };
  const r = await s.documents.updateOne({ _id: params.id, ...free }, { $set: { status: b.status, error: b.error, ...(b.status === "en_proces" ? { claimedBy: key.name, claimedAt: new Date() } : {}) } });
  if (!r.matchedCount) {
    const doc = await s.documents.findOne({ _id: params.id });
    if (!doc) throw notFound("No s'ha trobat el document");
    throw new HttpError(409, `Ja l'està processant ${doc.claimedBy}`);
  }
  publish({ topic: "safata" });
});