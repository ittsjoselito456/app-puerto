import { z } from "zod";
import { publicRoute } from "@/lib/api";
import { findDuplicates, impactSchema } from "@/lib/incidents";
export const POST = publicRoute({ limit: 40, body: z.object({ impact: impactSchema, lat: z.number(), lon: z.number() }) }, async ({ s, body }) => {
  const d = await findDuplicates(s, body.impact, body.lon, body.lat);
  return d.slice(0, 1).map((i) => ({ _id: i._id, impact: i.impact, zoneId: i.zoneId, createdAt: i.createdAt, status: i.status, confirmations: i.confirmations }));
});