import "server-only";
import { accuracy } from "./alert-rules";
import { downtime, median, operability, recoveryCurve } from "./costs";
import { getSettings, type Store } from "./db";
import { expireAlerts } from "./mare";
import { OPEN_STATUSES, type ImpactId, type PriorityId, type Settings } from "./domain";
import { scopeFor } from "./incidents";
import type { ClimateEvent, SessionUser } from "./types";

const mins = (a: Date, b: Date | null) => (b ? (+b - +a) / 60_000 : null);
const nums = (xs: (number | null)[]) => xs.filter((x): x is number => x != null && x >= 0);
const LIGHT = { timeline: 0, "reporter.name": 0, "reporter.contact": 0 } as const;

/** Tot el que necessita la pantalla de Situació en una sola crida. */
export async function overview(s: Store, user: SessionUser) {
  await expireAlerts(s);
  const now = new Date();
  const [zones, settings, event, open, alerts] = await Promise.all([
    s.zones.find().toArray(), getSettings(s),
    s.events.find({ phase: { $ne: "tancat" } }).sort({ start: -1 }).limit(1).next(),
    s.incidents.find({ ...scopeFor(user), status: { $in: [...OPEN_STATUSES, "resolta"] } }, { projection: LIGHT }).sort({ score: -1, createdAt: 1 }).limit(300).toArray(),
    // Alertes dels sensors amb la finestra encara oberta (les entitats externes no les veuen)
    user.role === "extern" ? [] : s.alerts.find({ status: { $ne: "descartada" }, "window.to": { $gt: now } }, { projection: { "origin.readings": 0 } }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);
  const from = event?.start ?? new Date(+now - 24 * 3600_000);
  const spans = await s.zoneHistory.find({ $or: [{ to: null }, { to: { $gt: from } }] }).toArray();
  const status = new Map(zones.map((z) => [z._id, z.status]));
  const active = open.filter((i) => i.status !== "resolta");
  const late = active.filter((i) => (i.status === "nova" ? i.dueAck : i.dueResolve) < now);
  const dt = downtime(spans, zones, settings.limitedFactor, from, now);
  const curve = event ? recoveryCurve(spans, zones, settings.limitedFactor, event.start, now) : [];
  return {
    operability: operability(zones, (id) => status.get(id) ?? "operatiu", settings.limitedFactor),
    lowest: curve.length ? Math.min(...curve.map((c) => c.v)) : null,
    open: active.length, p1: active.filter((i) => i.priority === "P1").length,
    unassigned: active.filter((i) => i.status === "nova").length, late: late.length, toClose: open.length - active.length,
    // Els costos són informació interna del port
    cost: user.role === "extern" ? null : dt.cost, costHours: dt.hours, curve, incidents: open, alerts,
  };
}

export async function eventStats(s: Store, ev: ClimateEvent, settings?: Settings) {
  const st = settings ?? (await getSettings(s));
  const to = ev.end ?? new Date();
  const [zones, spans, incidents, notices] = await Promise.all([
    s.zones.find().toArray(),
    s.zoneHistory.find({ from: { $lt: to }, $or: [{ to: null }, { to: { $gt: ev.start } }] }).toArray(),
    s.incidents.find({ eventId: ev._id }, { projection: LIGHT }).sort({ score: -1, createdAt: 1 }).toArray(),
    s.notices.find({ eventId: ev._id }).sort({ at: -1 }).toArray(),
  ]);
  const real = incidents.filter((i) => i.status !== "descartada");
  const orders = await s.orders.find({ incidentId: { $in: real.map((i) => i._id) } }, { projection: { cost: 1 } }).toArray();
  const dt = downtime(spans, zones, st.limitedFactor, ev.start, to);
  const damages = real.reduce((a, i) => a + (i.econ.cost ?? 0), 0);
  const works = orders.reduce((a, o) => a + (o.cost ?? 0), 0);
  const curve = recoveryCurve(spans, zones, st.limitedFactor, ev.start, to);
  return {
    incidents, notices, curve, downtime: dt, damages, works, total: dt.cost + damages + works,
    open: real.filter((i) => OPEN_STATUSES.includes(i.status)).length, count: real.length,
    medianAck: median(nums(real.map((i) => mins(i.registeredAt, i.ackAt)))), medianResolve: median(nums(real.map((i) => mins(i.registeredAt, i.resolvedAt)))),
    lowest: Math.min(...curve.map((c) => c.v)), durationH: (+to - +ev.start) / 3600_000,
  };
}

export async function analytics(s: Store, year: number) {
  const from = new Date(Date.UTC(year, 0, 1)), to = new Date(Date.UTC(year + 1, 0, 1));
  const now = new Date();
  const [all, zones, spans, settings, events] = await Promise.all([
    s.incidents.find({ createdAt: { $gte: from, $lt: to }, status: { $ne: "descartada" } }, { projection: LIGHT }).toArray(),
    s.zones.find().toArray(),
    s.zoneHistory.find({ from: { $lt: to }, $or: [{ to: null }, { to: { $gt: from } }] }).toArray(),
    getSettings(s), s.events.find({ start: { $gte: from, $lt: to } }).sort({ start: 1 }).toArray(),
  ]);
  const orders = await s.orders.find({ incidentId: { $in: all.map((i) => i._id) } }, { projection: { cost: 1 } }).toArray();
  const dt = downtime(spans, zones, settings.limitedFactor, from, now < to ? now : to);
  const group = (key: (i: (typeof all)[number]) => string | null) => {
    const m = new Map<string, number>();
    for (const i of all) { const k = key(i); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
  };
  const resolved = all.filter((i) => i.resolvedAt);
  const inSla = resolved.filter((i) => i.resolvedAt! <= i.dueResolve).length;
  const byPriority = (["P1", "P2", "P3", "P4"] as PriorityId[]).map((p) => {
    const xs = resolved.filter((i) => i.priority === p);
    return { id: p, n: xs.length, target: settings.sla[p].resolve, median: median(nums(xs.map((i) => mins(i.registeredAt, i.resolvedAt)))) };
  });
  // Punts que es repeteixen: mateix lloc i mateix impacte en dos o més episodis diferents
  const spots = new Map<string, { zoneId: string; impact: ImpactId; n: number; events: Set<string>; cost: number }>();
  for (const i of all) {
    const k = `${i.zoneId}|${i.impact}`;
    const e = spots.get(k) ?? { zoneId: i.zoneId, impact: i.impact, n: 0, events: new Set<string>(), cost: 0 };
    e.n++; e.cost += i.econ.cost ?? 0; if (i.eventId) e.events.add(i.eventId);
    spots.set(k, e);
  }
  const damages = all.reduce((a, i) => a + (i.econ.cost ?? 0), 0), works = orders.reduce((a, o) => a + (o.cost ?? 0), 0);
  // Mòdul d'IA: encert de la mare, decisions del pare i dades climàtiques completades
  const [alertStatus, inbox, autoMerges] = await Promise.all([
    s.alerts.find({ createdAt: { $gte: from, $lt: to } }, { projection: { status: 1 } }).toArray(),
    s.inbox.find({ createdAt: { $gte: from, $lt: to }, example: false, status: { $ne: "pendent" } }, { projection: { reviewedBy: 1 } }).toArray(),
    s.incidents.countDocuments({ createdAt: { $gte: from, $lt: to }, timeline: { $elemMatch: { by: "Embat (pare)", text: { $regex: "^Fusionada amb" } } } }),
  ]);
  const withClimate = all.filter((i) => i.climate);
  const ia = {
    alerts: { total: alertStatus.length, ...accuracy(alertStatus.map((a) => a.status)) },
    pareAuto: inbox.filter((x) => x.reviewedBy === "Embat (pare)").length, sacReviewed: inbox.filter((x) => x.reviewedBy !== "Embat (pare)").length, autoMerges,
    climatePct: withClimate.length ? Math.round((withClimate.filter((i) => i.climate!.values.length).length / withClimate.length) * 100) : null,
  };
  return {
    ia,
    year, total: all.length, events: events.length, downtime: dt, damages, works, cost: dt.cost + damages + works,
    medianAck: median(nums(all.map((i) => mins(i.registeredAt, i.ackAt)))), medianResolve: median(nums(resolved.map((i) => mins(i.registeredAt, i.resolvedAt)))),
    slaPct: resolved.length ? Math.round((inSla / resolved.length) * 100) : null, resolved: resolved.length,
    byPhenomenon: group((i) => i.phenomenon), byZone: group((i) => i.zoneId), byImpact: group((i) => i.impact), byChannel: group((i) => i.channel),
    byReporter: group((i) => i.reporter.kind), byPriority,
    repeats: [...spots.values()].filter((x) => x.events.size >= 2).map((x) => ({ ...x, events: x.events.size })).sort((a, b) => b.events - a.events || b.n - a.n),
    perEvent: await Promise.all(events.map(async (e) => {
      const st = await eventStats(s, e, settings);
      return { _id: e._id, name: e.name, phenomenon: e.phenomenon, phase: e.phase, start: e.start, count: st.count, total: st.total, downtime: st.downtime.cost, lowest: st.lowest, durationH: st.durationH };
    })),
  };
}