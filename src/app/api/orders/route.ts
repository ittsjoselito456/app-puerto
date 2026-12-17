import { route } from "@/lib/api";
export const GET = route({}, async ({ s, user }) => {
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  return s.orders.find({
    ...(user.role === "extern" ? { orgId: user.orgId } : {}),
    $or: [{ status: { $in: ["pendent", "en_curs"] } }, { createdAt: { $gt: since } }],
  }).sort({ priority: 1, createdAt: 1 }).limit(400).toArray();
});