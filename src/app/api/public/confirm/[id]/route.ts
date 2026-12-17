import { notFound, publicRoute } from "@/lib/api";
import { publish } from "@/lib/bus";
import { OPEN_STATUSES } from "@/lib/domain";
export const POST = publicRoute({ limit: 6 }, async ({ s, params }) => {
  const i = await s.incidents.findOneAndUpdate({ _id: params.id, status: { $in: OPEN_STATUSES } }, { $inc: { confirmations: 1 }, $set: { updatedAt: new Date() } }, { projection: { token: 1 } });
  if (!i) throw notFound("Aquest avís ja no està obert");
  publish({ topic: "incidencies", id: params.id });
  return { token: i.token };
});