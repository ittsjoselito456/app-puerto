import { HttpError, audit, route } from "@/lib/api";
import { pdeWorkbook } from "@/lib/excel";
export const GET = route({}, async ({ s, user, query }) => {
  if (user.role === "extern") throw new HttpError(403, "Només per al personal del port");
  const eventId = query.get("event");
  const year = Number(query.get("year")) || new Date().getFullYear();
  const filter = eventId ? { eventId } : { createdAt: { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) } };
  const [inc, ev, zn] = await Promise.all([
    s.incidents.find({ ...filter, status: { $ne: "descartada" } }).sort({ createdAt: 1 }).toArray(), s.events.find().toArray(), s.zones.find().toArray(),
  ]);
  const buf = await pdeWorkbook(inc, ev, zn);
  await audit(s, user, "exporta.puertos_del_estado", eventId ?? String(year), `${inc.length} impactes`);
  return new Response(new Uint8Array(buf), { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="registro-impactos-tarragona-${(eventId ?? String(year)).replace(/[^\w-]/g, "")}.xlsx"`,
  } });
});