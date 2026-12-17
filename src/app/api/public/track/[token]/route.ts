import { notFound, publicRoute } from "@/lib/api";
export const GET = publicRoute({ limit: 60 }, async ({ s, params }) => {
  let i = await s.incidents.findOne({ token: params.token.toUpperCase().slice(0, 12) });
  if (!i) throw notFound("No trobem cap avís amb aquest codi");
  const own = i.timeline.filter((t) => t.public);
  if (i.mergedInto) i = (await s.incidents.findOne({ _id: i.mergedInto })) ?? i;
  const zone = await s.zones.findOne({ _id: i.zoneId });
  const all = [...own, ...(own[0] && i.token !== params.token.toUpperCase() ? i.timeline.filter((t) => t.public && t.at > own[own.length - 1].at) : [])];
  return { impact: i.impact, zone: zone?.name ?? "", status: i.status, createdAt: own[0]?.at ?? i.createdAt, confirmations: i.confirmations, steps: all.map((t) => ({ at: t.at, text: t.text })) };
});