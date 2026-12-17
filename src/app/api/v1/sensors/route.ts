import { agentRoute } from "@/lib/api";
/** Sensors donats d'alta, per comprovar que el servidor de xarxa fa servir els mateixos identificadors. */
export const GET = agentRoute({}, async ({ s }) =>
  s.sensors.find({}, { projection: { devEui: 1, name: 1, zoneId: 1, lat: 1, lon: 1, metrics: 1, active: 1, lastSeenAt: 1 } }).toArray());
