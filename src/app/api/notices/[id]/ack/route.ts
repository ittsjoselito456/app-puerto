import { notFound, route } from "@/lib/api";
import { publish } from "@/lib/bus";
export const POST = route({ perm: "actualitza" }, async ({ s, user, params }) => {
  const n = await s.notices.findOne({ _id: params.id, orgIds: user.orgId });
  if (!n) throw notFound("No s'ha trobat l'avís");
  await s.notices.updateOne({ _id: n._id, "acks.orgId": { $ne: user.orgId } }, { $push: { acks: { orgId: user.orgId, by: user.name, at: new Date() } } });
  publish({ topic: "avisos", id: n._id });
});