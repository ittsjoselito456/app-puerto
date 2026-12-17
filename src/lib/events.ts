import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError, audit, notFound } from "./api";
import { publish } from "./bus";
import { nextCode, type Store } from "./db";
import { LEVELS, OP_STATUSES, PHASES, PHENOMENA, protocolFor, type LevelId, type OpStatusId, type PhaseId } from "./domain";
import { phenomenonSchema } from "./schemas";
import { sendMail } from "./mail";
import type { ClimateEvent, Notice, SessionUser } from "./types";

const levelSchema = z.enum(Object.keys(LEVELS) as [LevelId, ...LevelId[]]);
const phaseSchema = z.enum(Object.keys(PHASES) as [PhaseId, ...PhaseId[]]);
const paramsSchema = z.record(z.string().max(40), z.string().trim().max(60));
const text = (n: number) => z.string().trim().max(n);

export const eventCreateSchema = z.object({
  name: text(100).default(""), phenomenon: phenomenonSchema, level: levelSchema,
  phase: z.enum(["vigilancia", "emergencia"]).default("vigilancia"),
  params: paramsSchema.default({}), notify: z.array(text(40)).max(20).default([]), message: text(1000).default(""),
});
export const eventPatchSchema = z.object({
  name: text(100).min(3).optional(), level: levelSchema.optional(), phase: phaseSchema.optional(),
  params: paramsSchema.optional(), lessons: text(4000).optional(),
  task: z.object({ id: text(20), done: z.boolean() }).optional(),
  addTask: z.object({ phase: phaseSchema, text: text(160).min(3), orgId: text(40) }).optional(),
  note: text(1000).min(1).optional(),
});

export async function createEvent(s: Store, user: SessionUser, b: z.infer<typeof eventCreateSchema>) {
  const now = new Date();
  const month = now.toLocaleDateString("ca-ES", { month: "long", timeZone: "Europe/Madrid" });
  const doc: ClimateEvent = {
    _id: await nextCode(s, "EP", now), name: b.name || `${PHENOMENA[b.phenomenon].long}, ${month} ${now.getFullYear()}`,
    phenomenon: b.phenomenon, level: b.level, phase: b.phase, start: now, end: null, params: b.params, zones: [],
    tasks: protocolFor(b.phenomenon), phases: [{ phase: b.phase, at: now }],
    log: [{ at: now, by: user.name, kind: "estat", text: `Episodi obert en fase de ${PHASES[b.phase].label.toLowerCase()}, nivell ${LEVELS[b.level].label.toLowerCase()}` }],
    responsible: user.name, lessons: "", createdAt: now,
  };
  await s.events.insertOne(doc);
  if (b.notify.length) {
    await createNotice(s, user, {
      title: `${PHASES[b.phase].label}: ${doc.name}`, body: b.message || `S'ha obert l'episodi ${doc._id} amb nivell ${LEVELS[b.level].label.toLowerCase()}. Reviseu les tasques assignades.`,
      urgent: b.phase === "emergencia", orgIds: b.notify, eventId: doc._id, incidentId: null,
    });
  }
  await audit(s, user, "episodi.crea", doc._id, doc.name);
  publish({ topic: "episodis", id: doc._id });
  return doc;
}

export async function patchEvent(s: Store, user: SessionUser, id: string, b: z.infer<typeof eventPatchSchema>) {
  const ev = await s.events.findOne({ _id: id });
  if (!ev) throw notFound("No s'ha trobat l'episodi");
  const now = new Date();
  const set: Partial<ClimateEvent> = {}, push: Record<string, unknown> = {};
  const log: ClimateEvent["log"] = [];
  const say = (kind: "estat" | "nota" | "sistema", t: string) => log.push({ at: now, by: user.name, kind, text: t });

  if (b.name) set.name = b.name;
  if (b.lessons !== undefined) set.lessons = b.lessons;
  if (b.params) { set.params = b.params; say("sistema", "Paràmetres meteorològics actualitzats"); }
  if (b.level && b.level !== ev.level) { set.level = b.level; say("estat", `Nivell ${LEVELS[b.level].label.toLowerCase()}`); }
  if (b.note) say("nota", b.note);
  if (b.phase && b.phase !== ev.phase) {
    set.phase = b.phase;
    push.phases = { phase: b.phase, at: now };
    set.end = b.phase === "tancat" ? now : null;
    say("estat", `Fase: ${PHASES[b.phase].label}`);
    if (b.phase === "tancat") {
      const down = await s.zones.find({ status: { $ne: "operatiu" } }).toArray();
      if (down.length) throw new HttpError(409, `Encara hi ha ${down.length} zones sense obrir del tot: ${down.map((z) => z.name).slice(0, 3).join(", ")}. Actualitza-les abans de tancar.`);
    }
  }
  if (b.task) {
    const { id: taskId, done } = b.task;
    if (!ev.tasks.some((t) => t.id === taskId)) throw new HttpError(422, "Aquesta tasca no existeix");
    Object.assign(set, { "tasks.$[t].done": done, "tasks.$[t].doneBy": done ? user.name : null, "tasks.$[t].doneAt": done ? now.toISOString() : null });
  }
  if (b.addTask) {
    push.tasks = { id: `x${randomUUID().slice(0, 6)}`, ...b.addTask, done: false, doneBy: null, doneAt: null };
  }
  if (log.length) push.log = { $each: log };
  if (b.task && b.addTask) throw new HttpError(422, "Fes un canvi de tasques cada vegada");
  const r = await s.events.findOneAndUpdate({ _id: id }, {
    ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(push).length ? { $push: push } : {}),
  }, { returnDocument: "after", ...(b.task ? { arrayFilters: [{ "t.id": b.task.id }] } : {}) });
  await audit(s, user, "episodi.actualitza", id, Object.keys(b).join(", "));
  publish({ topic: "episodis", id });
  return r;
}

// ---------------------------------------------------------------- Zones
export const zonePatchSchema = z.object({
  status: z.enum(["operatiu", "limitat", "aturat"]).optional(), reason: text(200).default(""),
  costHour: z.number().min(0).max(1e6).optional(), criticality: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
});
export async function setZoneStatus(s: Store, by: string, zoneId: string, status: OpStatusId, reason: string, at = new Date()) {
  const zone = await s.zones.findOne({ _id: zoneId });
  if (!zone) throw notFound("No s'ha trobat la zona");
  if (zone.status === status && zone.statusReason === reason) return zone;
  const ev = await s.events.find({ phase: { $ne: "tancat" } }).sort({ start: -1 }).limit(1).next();
  await s.zoneHistory.updateMany({ zoneId, to: null }, { $set: { to: at } });
  if (status !== "operatiu") {
    await s.zoneHistory.insertOne({ _id: randomUUID(), zoneId, status, from: at, to: null, eventId: ev?._id ?? null, reason, by });
  }
  await s.zones.updateOne({ _id: zoneId }, { $set: { status, statusSince: at, statusReason: status === "operatiu" ? "" : reason } });
  if (ev) {
    await s.events.updateOne({ _id: ev._id }, {
      $push: { log: { at, by, kind: "estat", text: `${zone.name}: ${OP_STATUSES[status].label.toLowerCase()}${reason ? ` (${reason})` : ""}` } },
      ...(status !== "operatiu" ? { $addToSet: { zones: zoneId } } : {}),
    });
    publish({ topic: "episodis", id: ev._id });
  }
  publish({ topic: "zones", id: zoneId });
  return { ...zone, status, statusSince: at, statusReason: reason };
}

// ---------------------------------------------------------------- Avisos entre agents
export const noticeSchema = z.object({
  title: text(120).min(3, "Posa un títol"), body: text(2000).default(""), urgent: z.boolean().default(false),
  orgIds: z.array(text(40)).min(1, "Tria almenys un destinatari").max(20),
  eventId: text(30).nullable().default(null), incidentId: text(30).nullable().default(null),
});
/** `user` és una persona o, per als avisos automàtics (alertes dels sensors), el nom del sistema. */
export async function createNotice(s: Store, user: SessionUser | string, b: z.infer<typeof noticeSchema>) {
  const orgs = await s.orgs.find({ _id: { $in: b.orgIds } }).toArray();
  const by = typeof user === "string" ? user : user.name, own = typeof user === "string" ? null : user.orgId;
  const doc: Notice = {
    _id: randomUUID(), ...b, orgIds: orgs.map((o) => o._id), by, at: new Date(),
    acks: own && orgs.some((o) => o._id === own) ? [{ orgId: own, by, at: new Date() }] : [], // qui l'envia ja n'està al corrent
    email: await sendMail(orgs.map((o) => o.email).filter(Boolean), `${b.urgent ? "[URGENT] " : ""}${b.title}`, b.body),
  };
  await s.notices.insertOne(doc);
  await audit(s, user, "avis.envia", doc._id, doc.title);
  publish({ topic: "avisos", id: doc._id, nova: true });
  return doc;
}