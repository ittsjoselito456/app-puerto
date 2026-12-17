import { agentRoute } from "@/lib/api";
/** Alertes predictives de la mare (esquema propi, no és l'Excel). `?estat=activa` per veure només les obertes. */
export const GET = agentRoute({}, async ({ s, query }) => {
  const estat = query.get("estat");
  return s.alerts.find(estat && ["activa", "confirmada", "descartada"].includes(estat) ? { status: estat as "activa" } : {}, { projection: { noticeId: 0 } }).sort({ createdAt: -1 }).limit(200).toArray();
});
