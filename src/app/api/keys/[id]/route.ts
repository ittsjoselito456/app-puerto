import { audit, route } from "@/lib/api";
export const DELETE = route({ perm: "configura" }, async ({ s, user, params }) => {
  await s.apiKeys.updateOne({ _id: params.id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(s, user, "clau.revoca", params.id);
});