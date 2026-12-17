import { agentRoute } from "@/lib/api";
import { OPEN_STATUSES } from "@/lib/domain";
/** Incidències obertes, sense dades personals, perquè l'agent pugui evitar duplicats. */
export const GET = agentRoute({}, async ({ s }) =>
  s.incidents.find({ status: { $in: OPEN_STATUSES } }, {
    projection: { title: 1, description: 1, impact: 1, phenomenon: 1, zoneId: 1, loc: 1, severity: 1, priority: 1, status: 1, eventId: 1, createdAt: 1, workOrderId: 1 },
  }).sort({ createdAt: -1 }).limit(200).toArray());