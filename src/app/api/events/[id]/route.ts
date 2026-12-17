import { eventStats } from "@/lib/analytics";
import { notFound, route } from "@/lib/api";
import { eventPatchSchema, patchEvent } from "@/lib/events";
export const GET = route({}, async ({ s, user, params }) => {
  const event = await s.events.findOne({ _id: params.id });
  if (!event) throw notFound("No s'ha trobat l'episodi");
  const stats = await eventStats(s, event);
  if (user.role === "extern") {
    stats.incidents = stats.incidents.filter((i) => i.orgId === user.orgId || i.partners.includes(user.orgId));
    stats.notices = stats.notices.filter((n) => n.orgIds.includes(user.orgId));
    Object.assign(stats, { damages: null, works: null, total: null, downtime: { cost: null, hours: stats.downtime.hours, byZone: {} } });
  }
  return { event, stats };
});
export const PATCH = route({ perm: "episodis", body: eventPatchSchema }, ({ s, user, params, body }) => patchEvent(s, user, params.id, body));