import { notFound, route } from "@/lib/api";
import { can } from "@/lib/domain";
import { sendFile } from "@/lib/files";
import { scopeFor } from "@/lib/incidents";
export const GET = route({}, async ({ s, user, params }) => {
  const visible = await s.incidents.findOne({ "photos.id": params.id, ...scopeFor(user) }, { projection: { _id: 1 } });
  if (!visible && !can(user.role, "gestiona")) throw notFound("Fitxer no trobat");
  return sendFile(s, params.id);
});