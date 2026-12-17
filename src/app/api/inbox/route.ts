import { route } from "@/lib/api";
export const GET = route({ perm: "gestiona" }, async ({ s }) => {
  const [items, documents, keys] = await Promise.all([
    s.inbox.find().sort({ createdAt: -1 }).limit(100).toArray(),
    s.documents.find().sort({ at: -1 }).limit(50).toArray(),
    s.apiKeys.find({ revokedAt: null }, { projection: { hash: 0 } }).toArray(),
  ]);
  return { items, documents, agents: keys };
});