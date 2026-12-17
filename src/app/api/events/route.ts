import { route } from "@/lib/api";
import { createEvent, eventCreateSchema } from "@/lib/events";
export const GET = route({}, async ({ s }) => {
  const [events, counts] = await Promise.all([
    s.events.find({}, { projection: { log: 0 } }).sort({ start: -1 }).limit(200).toArray(),
    s.incidents.aggregate<{ _id: string; n: number; cost: number }>([
      { $match: { eventId: { $ne: null }, status: { $ne: "descartada" } } }, { $group: { _id: "$eventId", n: { $sum: 1 } } },
    ]).toArray(),
  ]);
  const n = new Map(counts.map((c) => [c._id, c.n]));
  return events.map((e) => ({ ...e, incidents: n.get(e._id) ?? 0 }));
});
export const POST = route({ perm: "episodis", body: eventCreateSchema }, ({ s, user, body }) => createEvent(s, user, body));