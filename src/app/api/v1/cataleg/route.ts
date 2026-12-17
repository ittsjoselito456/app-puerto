import { agentRoute } from "@/lib/api";
import { ECON_TYPES, IMPACTS, PHENOMENA, SEVERITIES } from "@/lib/domain";

/** Vocabulari que han de fer servir els agents d'IA. */
export const GET = agentRoute({}, async ({ s }) => {
  const zones = await s.zones.find({}, { projection: { name: 1, area: 1, lat: 1, lon: 1 } }).toArray();
  const list = <T extends Record<string, object>>(o: T) => Object.entries(o).map(([id, v]) => ({ id, ...v }));
  return {
    impactes: Object.entries(IMPACTS).map(([id, v]) => ({ id, label: v.label })), fenomens: list(PHENOMENA),
    severitats: Object.entries(SEVERITIES).map(([id, v]) => ({ id: Number(id), ...v })), impacteEconomic: list(ECON_TYPES), zones,
  };
});