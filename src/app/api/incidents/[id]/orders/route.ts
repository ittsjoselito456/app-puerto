import { z } from "zod";
import { HttpError, audit, route } from "@/lib/api";
import { createOrder, getIncident } from "@/lib/incidents";

const body = z.object({ title: z.string().trim().min(3).max(120), orgId: z.string().max(40), crew: z.string().trim().max(80).default(""), notes: z.string().trim().max(1000).default("") });
export const POST = route({ perm: "gestiona", body }, async ({ s, user, params, body: b }) => {
  const i = await getIncident(s, params.id, user);
  if (!(await s.orgs.findOne({ _id: b.orgId }))) throw new HttpError(422, "Tria un equip");
  const o = await createOrder(s, i, user.name, b);
  await s.incidents.updateOne({ _id: i._id }, {
    $push: { timeline: { at: new Date(), by: user.name, kind: "ordre", text: `Ordre de treball ${o._id} creada: ${o.title}` } },
    ...(b.orgId !== i.orgId ? { $addToSet: { partners: b.orgId } } : {}),
  });
  await audit(s, user, "ordre.crea", o._id, i._id);
  return o;
});