import { agentRoute } from "@/lib/api";
/** Cua de documents per processar. */
export const GET = agentRoute({}, async ({ s, query }) => {
  const st = query.get("status");
  const status = st === "en_proces" || st === "processat" || st === "error" ? st : "pendent";
  return s.documents.find({ status }, { projection: { fileId: 0 } }).sort({ at: 1 }).limit(50).toArray();
});