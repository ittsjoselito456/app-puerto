import { route } from "@/lib/api";
import { getSettings } from "@/lib/db";
import { can } from "@/lib/domain";
import { activeEvent, scopeFor } from "@/lib/incidents";

export const GET = route({}, async ({ s, user, req }) => {
  const manages = can(user.role, "gestiona");
  const [orgs, zones, settings, event, noves, safata, avisos, ordres, alertes, trucades] = await Promise.all([
    s.orgs.find().toArray(), s.zones.find().toArray(), getSettings(s), activeEvent(s),
    s.incidents.countDocuments({ ...scopeFor(user), status: "nova" }),
    manages ? s.inbox.countDocuments({ status: "pendent" }) : 0,
    s.notices.countDocuments({ orgIds: user.orgId, "acks.orgId": { $ne: user.orgId } }),
    s.orders.countDocuments({ status: { $in: ["pendent", "en_curs"] }, ...(user.role === "extern" ? { orgId: user.orgId } : {}) }),
    user.role === "extern" ? 0 : s.alerts.countDocuments({ status: "activa" }),
    manages ? s.calls.countDocuments({ status: "en_curs" }) : 0,
  ]);
  return {
    user, orgs, zones: user.role === "extern" ? zones.map((z) => ({ ...z, costHour: 0 })) : zones, settings, activeEvent: event, counts: { noves, safata, avisos, ordres, alertes, trucades },
    demo: process.env.DEMO_MODE === "true", publicUrl: (process.env.PUBLIC_URL || req.nextUrl.origin).replace(/\/$/, ""),
    // A Vercel cada petició pot anar a una instància diferent: el canal en directe no hi arriba, es consulta sovint
    realtime: process.env.VERCEL || process.env.REALTIME === "polling" ? "polling" : "sse",
  };
});