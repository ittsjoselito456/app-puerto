import { agentRoute, notFound } from "@/lib/api";
import { sendFile } from "@/lib/files";
export const GET = agentRoute({}, async ({ s, params }) => {
  const doc = await s.documents.findOne({ _id: params.id });
  if (!doc) throw notFound("No s'ha trobat el document");
  return sendFile(s, doc.fileId);
});