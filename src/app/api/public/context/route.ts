import { publicRoute } from "@/lib/api";
import { activeEvent } from "@/lib/incidents";
/** Només informació que pot veure tothom. */
export const GET = publicRoute({}, async ({ s }) => {
  const [zones, ev] = await Promise.all([s.zones.find({}, { projection: { name: 1, area: 1, lat: 1, lon: 1, status: 1 } }).toArray(), activeEvent(s)]);
  return { zones, event: ev ? { phenomenon: ev.phenomenon, level: ev.level, phase: ev.phase } : null };
});