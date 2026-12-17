import { HttpError, audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
import { rosmimanCsv } from "@/lib/excel";
export const GET = route({ perm: "actualitza" }, async ({ s, user, query }) => {
  if (user.role === "extern") throw new HttpError(403, "Només per al personal del port");
  const onlyNew = query.get("all") !== "1";
  const orders = await s.orders.find({
    status: { $ne: "cancellada" }, ...(onlyNew ? { "rosmiman.exportedAt": null } : {}),
  }).sort({ createdAt: 1 }).toArray();
  const [inc, zn, og] = await Promise.all([
    s.incidents.find({ _id: { $in: orders.map((o) => o.incidentId) } }).toArray(), s.zones.find().toArray(), s.orgs.find().toArray(),
  ]);
  const csv = rosmimanCsv(orders, new Map(inc.map((i) => [i._id, i])), new Map(zn.map((z) => [z._id, z])), new Map(og.map((o) => [o._id, o.name])));
  await s.orders.updateMany({ _id: { $in: orders.map((o) => o._id) }, "rosmiman.exportedAt": null }, { $set: { "rosmiman.exportedAt": new Date() } });
  await audit(s, user, "exporta.rosmiman", "ordres", `${orders.length} ordres`);
  publish({ topic: "ordres" });
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rosmiman-${new Date().toISOString().slice(0, 10)}.csv"` } });
});