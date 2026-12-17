import { route } from "@/lib/api";
import { OPEN_STATUSES, can } from "@/lib/domain";
import { actionSchema, applyAction, findDuplicates, getIncident, mask, withReporter } from "@/lib/incidents";
import { completeClimate } from "@/lib/climate";
import { later } from "@/lib/later";

export const GET = route({}, async ({ s, user, params }) => {
  const i = await getIncident(s, params.id, user);
  const manages = can(user.role, "gestiona");
  const [orders, notices, dup, changes, alerts, events] = await Promise.all([
    s.orders.find({ incidentId: i._id }).sort({ createdAt: 1 }).toArray(),
    s.notices.find({ incidentId: i._id, ...(user.role === "extern" ? { orgIds: user.orgId } : {}) }).sort({ at: -1 }).toArray(),
    manages && OPEN_STATUSES.includes(i.status) ? findDuplicates(s, i.impact, i.loc.coordinates[0], i.loc.coordinates[1], i._id) : [],
    user.role === "extern" ? [] : s.changes.find({ entityId: i._id }).sort({ at: -1 }).limit(60).toArray(),
    s.alerts.find({ impactIds: i._id }, { projection: { phenomenon: 1, level: 1, zoneId: 1, window: 1, peak: 1, status: 1 } }).toArray(),
    i.review?.event ? s.events.find({ _id: { $in: i.review.event.candidates } }, { projection: { name: 1, phenomenon: 1, start: 1, end: 1 } }).toArray() : [],
  ]);
  // Els que el pare ha marcat per revisar, amb el títol per poder decidir sense obrir-los
  const flagged = i.review?.duplicates.length ? await s.incidents.find({ _id: { $in: i.review.duplicates.map((d) => d.id) } }, { projection: { title: 1, createdAt: 1, status: 1 } }).toArray() : [];
  return {
    incident: await withReporter(s, i, user), orders, notices, changes, alerts, events,
    duplicates: dup.map((d) => ({ _id: d._id, title: d.title, createdAt: d.createdAt, status: d.status })),
    review: (i.review?.duplicates ?? []).map((d) => ({ ...d, ...flagged.find((f) => f._id === d.id) })),
  };
});
export const PATCH = route({ body: actionSchema }, async ({ s, user, params, body }) => {
  const before = await getIncident(s, params.id, user);
  const r = await applyAction(s, user, params.id, body);
  // Si canvia el fenomen o el lloc, el pare torna a buscar les dades climàtiques
  if (r.phenomenon !== before.phenomenon || r.zoneId !== before.zoneId || r.loc.coordinates.join() !== before.loc.coordinates.join()) later(() => completeClimate(s, r._id));
  return mask(r, user);
});
