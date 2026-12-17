import { HttpError, audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
import { can } from "@/lib/domain";
import { setZoneStatus, zonePatchSchema } from "@/lib/events";
export const PATCH = route({ perm: "actualitza", body: zonePatchSchema }, async ({ s, user, params, body }) => {
  if (user.role === "extern") throw new HttpError(403, "Només el personal del port pot canviar l'estat d'una zona");
  if (body.costHour !== undefined || body.criticality !== undefined) {
    if (!can(user.role, "configura")) throw new HttpError(403, "Només Administració pot canviar aquests valors");
    const { costHour, criticality } = body;
    await s.zones.updateOne({ _id: params.id }, { $set: { ...(costHour !== undefined ? { costHour } : {}), ...(criticality !== undefined ? { criticality } : {}) } });
    publish({ topic: "configuracio" });
  }
  if (body.status) await setZoneStatus(s, user.name, params.id, body.status, body.reason);
  await audit(s, user, "zona.actualitza", params.id, body.status ?? "parametres");
});