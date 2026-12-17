import type { Filter } from "mongodb";
import { z } from "zod";
import { audit, route } from "@/lib/api";
import { OPEN_STATUSES, type ChannelId } from "@/lib/domain";
import { createIncident, findDuplicates, mask, reportSchema, scopeFor } from "@/lib/incidents";
import { runPare } from "@/lib/pare";
import type { Incident } from "@/lib/types";

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const GET = route({}, async ({ s, user, query }) => {
  const f: Filter<Incident>[] = [scopeFor(user)];
  const eq = (k: string, v: string | null) => { if (v) f.push({ [k]: v } as Filter<Incident>); };
  const st = query.get("status");
  if (st === "obertes") f.push({ status: { $in: OPEN_STATUSES } });
  else eq("status", st);
  for (const k of ["zoneId", "impact", "eventId", "orgId", "priority", "phenomenon"]) eq(k, query.get(k));
  const q = query.get("q")?.trim().slice(0, 80);
  if (q) { const r = { $regex: esc(q), $options: "i" }; f.push({ $or: [{ _id: r }, { title: r }, { description: r }, { token: r }] } as Filter<Incident>); }
  const list = await s.incidents.find({ $and: f }, { projection: { timeline: 0 } }).sort({ createdAt: -1 }).limit(500).toArray();
  return list.map((i) => mask(i as Incident, user));
});

const createSchema = z.object({ channel: z.enum(["telefon", "correu", "intern"]).default("intern"), report: reportSchema });
export const POST = route({ perm: "actualitza", body: createSchema }, async ({ s, user, body }) => {
  const i = await createIncident(s, body.report, { channel: body.channel as ChannelId, by: user.name });
  // Una entitat externa ha de poder seguir el que ella mateixa ha avisat
  if (user.role === "extern") await s.incidents.updateOne({ _id: i._id }, { $addToSet: { partners: user.orgId } });
  await audit(s, user, "incidencia.crea", i._id, i.title);
  const pare = await runPare(s, i._id).catch((e) => { console.error("[pare]", i._id, e); return null; });
  const dup = await findDuplicates(s, i.impact, i.loc.coordinates[0], i.loc.coordinates[1], i._id);
  return { _id: i._id, token: i.token, duplicates: dup.map((d) => d._id), pare };
});