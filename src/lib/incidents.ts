import "server-only";
import { randomBytes } from "node:crypto";
import type { Filter } from "mongodb";
import { z } from "zod";
import { HttpError, audit, notFound } from "./api";
import { publish } from "./bus";
import { distance } from "./costs";
import { getSettings, nextCode, type Store } from "./db";
import {
  IMPACTS, OPEN_STATUSES, PORT_CENTER, PRIORITIES, SEVERITIES, STATUSES, can, initialSeverity, priorityOf, priorityScore,
  type ChannelId, type ImpactId, type PhenomenonId, type Settings, type Severity,
} from "./domain";
import { recordChanges } from "./history";
import { sendMail } from "./mail";
import { econSchema, impactSchema, phenomenonSchema, reportSchema, severitySchema, type ReportInput } from "./schemas";
import type { ClimateEvent, Incident, IncidentReview, Photo, SessionUser, TimelineEntry, WorkOrder, Zone } from "./types";

export { econSchema, impactSchema, phenomenonSchema, reportSchema, severitySchema, type ReportInput };
const text = (max: number) => z.string().trim().max(max);

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sense caràcters que es confonen
export const newToken = () => [...randomBytes(8)].map((b) => ALPHABET[b % ALPHABET.length]).join("");

export function nearestZone(zones: Zone[], lon: number, lat: number) {
  return zones.map((zone) => ({ zone, d: distance([lon, lat], [zone.lon, zone.lat]) })).sort((a, b) => a.d - b.d)[0];
}

export async function activeEvent(s: Store): Promise<ClimateEvent | null> {
  return s.events.find({ phase: { $ne: "tancat" } }).sort({ start: -1 }).limit(1).next();
}

/** Incidències obertes del mateix tipus, a menys de 150 m i de les últimes 24 h. */
export async function findDuplicates(s: Store, impact: ImpactId, lon: number, lat: number, except?: string) {
  return s.incidents.find({
    ...(except ? { _id: { $ne: except } } : {}),
    impact, status: { $in: OPEN_STATUSES }, createdAt: { $gt: new Date(Date.now() - 24 * 3600_000) },
    loc: { $near: { $geometry: { type: "Point", coordinates: [lon, lat] }, $maxDistance: 150 } },
  }).limit(5).toArray();
}

const due = (from: Date, minutes: number) => new Date(+from + minutes * 60_000);

/**
 * Registra l'avís tal com arriba. L'episodi, la fusió amb avisos repetits i les dades climàtiques
 * els decideix després el pare (pare.ts), igual per a tots els canals.
 */
export async function createIncident(
  s: Store, input: ReportInput,
  ctx: { channel: ChannelId; by: string; photos?: Photo[]; ai?: Incident["ai"]; econ?: Incident["econ"]; receivedAt?: Date | null },
) {
  const [zones, settings] = await Promise.all([s.zones.find().toArray(), getSettings(s)]);
  let zone = zones.find((x) => x._id === input.zoneId);
  if (!zone && input.lat != null && input.lon != null) zone = nearestZone(zones, input.lon, input.lat)?.zone;
  if (!zone) throw new HttpError(422, "Indica on passa: marca el punt al mapa o tria una zona");
  const lon = input.lon ?? zone.lon, lat = input.lat ?? zone.lat;
  const now = new Date();
  // Hora de recepció declarada pel canal (trucada, correu): els terminis compten des d'aquí.
  // Si no se sap quan va passar, com a tard va ser quan ens va arribar.
  const registeredAt = ctx.receivedAt && ctx.receivedAt < now ? ctx.receivedAt : now;
  const createdAt = input.occurredAt && input.occurredAt < registeredAt ? input.occurredAt : registeredAt;
  const severity = (input.severity ?? initialSeverity(input.impact, input.danger, input.blocks)) as Severity;
  const pi = { severity, criticality: zone.criticality, danger: input.danger, blocks: input.blocks };
  const priority = priorityOf(pi);
  const doc: Incident = {
    _id: await nextCode(s, "INC", now), token: newToken(),
    title: input.title || `${IMPACTS[input.impact].label} · ${zone.name}`,
    description: input.description, impact: input.impact,
    phenomenon: input.phenomenon ?? null,
    zoneId: zone._id, loc: { type: "Point", coordinates: [lon, lat] }, place: input.place,
    severity, priority, score: priorityScore(pi), status: "nova", danger: input.danger, blocks: input.blocks,
    eventId: input.eventId ?? null, orgId: null, partners: [],
    reporter: { kind: input.reporter.kind, lang: input.reporter.lang }, channel: ctx.channel, confirmations: 0, photos: ctx.photos ?? [],
    econ: ctx.econ ?? { type: "cap", cost: null },
    createdAt, registeredAt, ackAt: null, startedAt: null, resolvedAt: null, closedAt: null,
    dueAck: due(registeredAt, settings.sla[priority].ack), dueResolve: due(registeredAt, settings.sla[priority].resolve),
    resolution: "", mergedInto: null, ai: ctx.ai ?? null, climate: null, review: null, workOrderId: null, purgedAt: null, updatedAt: now,
    timeline: [{ at: now, by: ctx.by, kind: "estat", text: "Avís rebut", public: true }],
  };
  await s.incidents.insertOne(doc);
  // Dades personals a part i només si n'hi ha (minimització)
  const { name, contact } = input.reporter;
  if (name || contact) await s.reporters.insertOne({ _id: doc._id, name, contact, createdAt: now });
  publish({ topic: "incidencies", id: doc._id, nova: true });
  return doc;
}

/** Les entitats externes només veuen les incidències on participen. */
export function scopeFor(user: SessionUser): Filter<Incident> {
  return user.role === "extern" ? { $or: [{ orgId: user.orgId }, { partners: user.orgId }] } : {};
}
/** A les llistes i a les respostes de les accions, mai hi ha dades personals. */
export function mask(i: Incident, _user?: SessionUser): Incident {
  return { ...i, reporter: { kind: i.reporter.kind, lang: i.reporter.lang } };
}
/** A la fitxa, el nom i el contacte només per a qui hi té permís. La resta veu «Reservat». */
export async function withReporter(s: Store, i: Incident, user: SessionUser): Promise<Incident> {
  const r = await s.reporters.findOne({ _id: i._id });
  const name = r?.name ?? "", contact = r?.contact ?? "", ok = can(user.role, "dadesPersonals");
  return { ...i, reporter: { kind: i.reporter.kind, lang: i.reporter.lang, name: ok ? name : name && "Reservat", contact: ok ? contact : contact && "Reservat" } };
}
/** Bases de dades d'abans: treu el nom i el contacte del document de la incidència i els porta a `reporters`. */
export async function migrateReporters(s: Store) {
  const legacy = await s.incidents.find({ $or: [{ "reporter.name": { $exists: true } }, { "reporter.contact": { $exists: true } }] }, { projection: { reporter: 1, createdAt: 1, purgedAt: 1 } }).toArray();
  for (const i of legacy) {
    const { name = "", contact = "" } = i.reporter;
    if ((name || contact) && !i.purgedAt) await s.reporters.updateOne({ _id: i._id }, { $setOnInsert: { name, contact, createdAt: i.createdAt } }, { upsert: true });
  }
  if (legacy.length) await s.incidents.updateMany({ _id: { $in: legacy.map((x) => x._id) } }, { $unset: { "reporter.name": "", "reporter.contact": "" } });
  return legacy.length;
}
export async function getIncident(s: Store, id: string, user: SessionUser) {
  const i = await s.incidents.findOne({ _id: id, ...scopeFor(user) });
  if (!i) throw notFound("No s'ha trobat la incidència");
  return i;
}

// ---------------------------------------------------------------- Accions
export const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assigna"), orgId: text(40).min(1), severity: severitySchema, impact: impactSchema.optional(),
    danger: z.boolean(), blocks: z.boolean(), partners: z.array(text(40)).max(12).default([]),
    createOrder: z.boolean().default(true), note: text(1000).default(""),
  }),
  z.object({ action: z.literal("inicia") }),
  z.object({ action: z.literal("resol"), resolution: text(1500).min(3, "Explica breument què s'ha fet"), econType: econSchema, cost: z.number().min(0).max(1e8).nullable() }),
  z.object({ action: z.literal("tanca") }),
  z.object({ action: z.literal("reobre"), reason: text(500).min(3, "Explica per què") }),
  z.object({ action: z.literal("descarta"), reason: text(500).min(3, "Explica per què") }),
  z.object({ action: z.literal("fusiona"), into: text(30).min(1) }),
  z.object({ action: z.literal("nota"), text: text(1000).min(1, "Escriu la nota"), public: z.boolean().default(false) }),
  z.object({
    action: z.literal("edita"), title: text(120).min(3).optional(), description: text(2000).optional(), zoneId: text(60).optional(),
    lat: z.number().optional(), lon: z.number().optional(), place: text(160).optional(),
    phenomenon: phenomenonSchema.nullable().optional(), eventId: text(30).nullable().optional(),
  }),
  // Decisions del SAC sobre el que el pare ha marcat per revisar
  z.object({ action: z.literal("no_duplicat") }),
  z.object({ action: z.literal("confirma_episodi"), eventId: text(30).nullable() }),
]);
export type Action = z.infer<typeof actionSchema>;

/** Treu de la llista del SAC el que ja s'ha decidit. Si no queda res per revisar, `null`. */
function review(i: Incident, change: Partial<IncidentReview>): IncidentReview | null {
  const r = { duplicates: i.review?.duplicates ?? [], event: i.review?.event ?? null, ...change };
  return r.duplicates.length || r.event ? r : null;
}

const FROM: Partial<Record<Action["action"], Incident["status"][]>> = {
  assigna: ["nova", "validada", "en_curs"], inicia: ["validada"], resol: ["validada", "en_curs"], tanca: ["resolta"],
  reobre: ["resolta", "tancada", "descartada"], descarta: ["nova", "validada"], fusiona: ["nova", "validada"],
  no_duplicat: ["nova", "validada", "en_curs"],
};

export async function applyAction(s: Store, user: SessionUser, id: string, a: Action) {
  const i = await getIncident(s, id, user);
  if (!can(user.role, "actualitza")) throw new HttpError(403, "El teu perfil només pot consultar");
  const managerOnly = ["assigna", "tanca", "reobre", "descarta", "fusiona", "edita", "no_duplicat", "confirma_episodi"].includes(a.action);
  if (managerOnly && !can(user.role, "gestiona")) throw new HttpError(403, "Només l'equip de coordinació pot fer aquesta acció");
  if (user.role === "extern" && i.orgId !== user.orgId && ["inicia", "resol"].includes(a.action)) throw new HttpError(403, "Hi col·laboreu, però l'actuació la porta un altre equip. Podeu afegir-hi notes i fotos.");
  const allowed = FROM[a.action];
  if (allowed && !allowed.includes(i.status)) throw new HttpError(409, `No es pot fer: la incidència està «${STATUSES[i.status].label.toLowerCase()}»`);

  const now = new Date();
  const set: Partial<Incident> = { updatedAt: now };
  const log: TimelineEntry[] = [];
  const push = (kind: TimelineEntry["kind"], t: string, pub = false) => log.push({ at: now, by: user.name, kind, text: t, public: pub });

  // El que toca altres documents es fa al final, només si aquest canvi ha guanyat (vegeu findOneAndUpdate)
  const after: (() => Promise<unknown>)[] = [];
  switch (a.action) {
    case "assigna": {
      const [org, zone, settings] = await Promise.all([s.orgs.findOne({ _id: a.orgId }), s.zones.findOne({ _id: i.zoneId }), getSettings(s)]);
      if (!org) throw new HttpError(422, "Tria qui se n'encarrega");
      const pi = { severity: a.severity, criticality: zone?.criticality ?? 1, danger: a.danger, blocks: a.blocks };
      const priority = priorityOf(pi);
      Object.assign(set, {
        orgId: a.orgId, severity: a.severity, danger: a.danger, blocks: a.blocks, impact: a.impact ?? i.impact,
        partners: a.partners.filter((x) => x !== a.orgId), priority, score: priorityScore(pi),
        status: i.status === "nova" ? "validada" : i.status, ackAt: i.ackAt ?? now,
        dueResolve: due(i.registeredAt, settings.sla[priority].resolve),
      } satisfies Partial<Incident>);
      push("estat", `Assignada a ${org.name} amb prioritat ${priority} (${PRIORITIES[priority].label.toLowerCase()})`);
      log.push({ at: now, by: "Embat", kind: "estat", text: "Avís comprovat. Ja té un equip assignat.", public: true });
      if (a.note) push("nota", a.note);
      // ROSMIMAN: 1 impacte = 1 ordre de treball. Si ja n'hi ha una sense acabar, passa al nou equip.
      after.push(async () => {
        const ot = await s.orders.findOne({ incidentId: id, status: { $ne: "cancellada" } });
        if (ot) {
          if (ot.status !== "feta" && (ot.orgId !== a.orgId || ot.priority !== priority)) await s.orders.updateOne({ _id: ot._id }, { $set: { orgId: a.orgId, priority } });
          return;
        }
        if (!a.createOrder) return;
        const o = await createOrder(s, { ...i, ...set } as Incident, user.name, {});
        await s.incidents.updateOne({ _id: id }, { $push: { timeline: { at: now, by: user.name, kind: "ordre", text: `Ordre de treball ${o._id} creada` } } });
      });
      after.push(async () => {
        const before = new Set([i.orgId, ...i.partners]);
        const orgs = await s.orgs.find({ _id: { $in: [a.orgId, ...a.partners].filter((x) => !before.has(x)) } }).toArray();
        const link = `${(process.env.PUBLIC_URL ?? "").replace(/\/$/, "")}/incidencies/${id}`;
        // Sense esperar el servidor de correu: assignar ha de ser immediat
        void sendMail(orgs.map((o) => o.email).filter(Boolean), `[${priority}] ${i.title}`, `${org.name} se n'encarrega. Zona: ${zone?.name ?? ""}.\nPrioritat: ${PRIORITIES[priority].label.toLowerCase()}${a.danger ? ", hi ha perill per a les persones" : ""}.\n\n${link}`);
      });
      break;
    }
    case "inicia":
      Object.assign(set, { status: "en_curs", startedAt: now });
      push("estat", "Actuació iniciada", true);
      break;
    case "resol":
      Object.assign(set, {
        status: "resolta", resolvedAt: now, startedAt: i.startedAt ?? now, resolution: a.resolution,
        econ: { type: a.econType, cost: a.econType === "cap" ? 0 : a.cost },
      });
      push("estat", "Incidència resolta", true);
      push("nota", a.resolution);
      after.push(() => s.orders.updateMany({ incidentId: id, status: { $in: ["pendent", "en_curs"] } }, { $set: { status: "feta", doneAt: now, "steps.$[].done": true } }));
      break;
    case "tanca":
      Object.assign(set, { status: "tancada", closedAt: now });
      push("estat", "Comprovada i tancada", true);
      break;
    case "reobre":
      Object.assign(set, { status: i.orgId ? "validada" : "nova", resolvedAt: null, closedAt: null, startedAt: null, mergedInto: null });
      push("estat", `Reoberta: ${a.reason}`);
      log.push({ at: now, by: "Embat", kind: "estat", text: "L'avís s'ha tornat a obrir", public: true });
      break;
    case "descarta":
      Object.assign(set, { status: "descartada", closedAt: now, ackAt: i.ackAt ?? now, review: null });
      push("estat", `Descartada: ${a.reason}`);
      log.push({ at: now, by: "Embat", kind: "estat", text: "Avís revisat: no cal cap actuació", public: true });
      after.push(() => s.orders.updateMany({ incidentId: id, status: { $in: ["pendent", "en_curs"] } }, { $set: { status: "cancellada" } }));
      break;
    case "fusiona": {
      if (a.into === id) throw new HttpError(422, "No es pot fusionar amb ella mateixa");
      const target = await getIncident(s, a.into, user);
      after.push(() => s.incidents.updateOne({ _id: target._id }, {
        $inc: { confirmations: 1 + i.confirmations }, $set: { updatedAt: now },
        $push: {
          photos: { $each: i.photos },
          timeline: { at: now, by: user.name, kind: "nota", text: `S'hi ha fusionat ${id}${i.description ? `: «${i.description}»` : ""}` },
        },
      }));
      Object.assign(set, { status: "descartada", mergedInto: target._id, closedAt: now, ackAt: i.ackAt ?? now, review: null });
      push("estat", `Fusionada amb ${target._id}`);
      log.push({ at: now, by: "Embat", kind: "estat", text: "Ja teníem aquest avís. S'ha afegit a l'anterior.", public: true });
      after.push(() => s.orders.updateMany({ incidentId: id, status: { $in: ["pendent", "en_curs"] } }, { $set: { status: "cancellada" } }));
      break;
    }
    case "nota":
      push("nota", a.text, a.public);
      break;
    case "edita": {
      const { action: _a, lat, lon, ...rest } = a;
      Object.assign(set, rest);
      if (lat != null && lon != null) set.loc = { type: "Point", coordinates: [lon, lat] };
      if (a.eventId !== undefined) set.review = review(i, { event: null });
      push("sistema", "Dades corregides");
      break;
    }
    case "no_duplicat":
      set.review = review(i, { duplicates: [] });
      push("sistema", `No és un avís repetit${i.review?.duplicates.length ? ` de ${i.review.duplicates.map((d) => d.id).join(", ")}` : ""}: es manté com a impacte nou`);
      break;
    case "confirma_episodi": {
      const ev = a.eventId ? await s.events.findOne({ _id: a.eventId }) : null;
      if (a.eventId && !ev) throw new HttpError(422, "Aquest episodi no existeix");
      Object.assign(set, { eventId: ev?._id ?? null, review: review(i, { event: null }), ...(ev && !i.phenomenon ? { phenomenon: ev.phenomenon } : {}) });
      push("sistema", ev ? `Episodi confirmat: ${ev._id}` : "No forma part de cap episodi");
      break;
    }
  }
  const r = await s.incidents.findOneAndUpdate({ _id: id, status: i.status }, { $set: set, $push: { timeline: { $each: log } } }, { returnDocument: "after" });
  if (!r) throw new HttpError(409, "Algú altre l'acaba de modificar. Torna-ho a provar.");
  await recordChanges(s, user.name, "incidencia", id, i, set);
  for (const f of after) await f();
  await audit(s, user, `incidencia.${a.action}`, id);
  publish({ topic: "incidencies", id });
  return r;
}

// ---------------------------------------------------------------- Ordres de treball
export async function createOrder(s: Store, i: Incident, by: string, o: { title?: string; orgId?: string; crew?: string; notes?: string }) {
  const prev = await s.orders.findOne({ incidentId: i._id, status: { $ne: "cancellada" } });
  if (prev) throw new HttpError(409, `Aquest impacte ja té l'ordre ${prev._id}. A ROSMIMAN, cada impacte té una sola ordre de treball: si cal un altre equip, afegeix-lo com a col·laborador.`);
  const doc: WorkOrder = {
    _id: await nextCode(s, "OT"), incidentId: i._id, title: o.title || i.title, orgId: o.orgId ?? i.orgId ?? "manteniment",
    zoneId: i.zoneId, priority: i.priority, status: "pendent", crew: o.crew ?? "",
    steps: IMPACTS[i.impact].steps.map((t) => ({ text: t, done: false })),
    hours: null, cost: null, notes: o.notes ?? "", rosmiman: { ref: "", exportedAt: null },
    createdAt: new Date(), createdBy: by, startedAt: null, doneAt: null,
  };
  await s.orders.insertOne(doc);
  await s.incidents.updateOne({ _id: i._id }, { $set: { workOrderId: doc._id } });
  publish({ topic: "ordres", id: doc._id });
  return doc;
}

export const orderPatchSchema = z.object({
  status: z.enum(["pendent", "en_curs", "feta", "cancellada"]).optional(),
  crew: text(80).optional(), notes: text(1500).optional(),
  hours: z.number().min(0).max(10000).nullable().optional(), cost: z.number().min(0).max(1e8).nullable().optional(),
  rosmimanRef: text(40).optional(),
  step: z.object({ index: z.number().int().min(0).max(50), done: z.boolean() }).optional(),
});

export async function patchOrder(s: Store, user: SessionUser, id: string, p: z.infer<typeof orderPatchSchema>) {
  const o = await s.orders.findOne({ _id: id });
  if (!o || (user.role === "extern" && o.orgId !== user.orgId)) throw notFound("No s'ha trobat l'ordre de treball");
  const now = new Date();
  const set: Record<string, unknown> = {};
  for (const k of ["crew", "notes", "hours", "cost"] as const) if (p[k] !== undefined) set[k] = p[k];
  if (p.rosmimanRef !== undefined) set["rosmiman.ref"] = p.rosmimanRef;
  if (p.step) {
    if (!o.steps[p.step.index]) throw new HttpError(422, "Aquest pas no existeix");
    set[`steps.${p.step.index}.done`] = p.step.done;
  }
  const start = p.status === "en_curs" || (p.step?.done && o.status === "pendent");
  if (p.status) set.status = p.status;
  if (start) { set.status = "en_curs"; set.startedAt = o.startedAt ?? now; }
  if (p.status === "feta") { set.doneAt = now; set.startedAt = o.startedAt ?? now; set.steps = o.steps.map((x) => ({ ...x, done: true })); }
  if (p.status === "pendent") { set.startedAt = null; set.doneAt = null; }
  if (!Object.keys(set).length) return o;
  const r = (await s.orders.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: "after" }))!;
  await recordChanges(s, user.name, "ordre", id, { ...o, rosmimanRef: o.rosmiman.ref }, { ...set, ...(p.rosmimanRef !== undefined ? { rosmimanRef: p.rosmimanRef } : {}) });

  // L'ordre i la incidència avancen juntes: l'equip no ho ha d'apuntar dues vegades.
  if (start) {
    await s.incidents.updateOne({ _id: o.incidentId, status: "validada" }, {
      $set: { status: "en_curs", startedAt: now, updatedAt: now },
      $push: { timeline: { at: now, by: user.name, kind: "estat", text: "Actuació iniciada", public: true } },
    });
  }
  // El sistema llegeix l'estat de l'ordre: OT tancada -> impacte resolt. El SAC el comprova i el tanca.
  if (p.status === "feta" && o.status !== "feta") {
    const inc = await s.incidents.findOne({ _id: o.incidentId });
    if (inc && ["validada", "en_curs"].includes(inc.status)) {
      const res = { status: "resolta" as const, resolvedAt: now, startedAt: inc.startedAt ?? r.startedAt ?? now, resolution: inc.resolution || r.notes || `Feina feta (ordre ${id})`, updatedAt: now };
      const done = await s.incidents.updateOne({ _id: inc._id, status: inc.status }, {
        $set: res,
        $push: { timeline: { $each: [
          { at: now, by: user.name, kind: "ordre", text: `${id} tancada: la incidència passa a resolta. Falta comprovar-la i revisar-ne el cost.` },
          { at: now, by: "Embat", kind: "estat", text: "Incidència resolta", public: true },
        ] } },
      });
      if (done.modifiedCount) await recordChanges(s, user.name, "incidencia", inc._id, inc, res);
    } else {
      await s.incidents.updateOne({ _id: o.incidentId }, { $set: { updatedAt: now }, $push: { timeline: { at: now, by: user.name, kind: "ordre", text: `${id} acabada.` } } });
    }
  }
  if (p.status === "cancellada") await s.incidents.updateOne({ _id: o.incidentId, workOrderId: id }, { $set: { workOrderId: null } });
  await audit(s, user, "ordre.actualitza", id, p.status ?? "");
  publish({ topic: "ordres", id });
  publish({ topic: "incidencies", id: o.incidentId });
  return r;
}

// ---------------------------------------------------------------- Protecció de dades
/** Esborra nom i contacte de qui va avisar quan la incidència fa `retentionDays` que està tancada, i el text original dels informes d'IA ja revisats. */
export async function purgePersonalData(s: Store, settings: Settings) {
  const limit = new Date(Date.now() - settings.retentionDays * 24 * 3600_000);
  const ids = (await s.incidents.find({ purgedAt: null, status: { $in: ["tancada", "descartada"] }, closedAt: { $lt: limit } }, { projection: { _id: 1 } }).toArray()).map((x) => x._id);
  if (ids.length) {
    await s.reporters.deleteMany({ _id: { $in: ids } });
    await s.incidents.updateMany({ _id: { $in: ids } }, { $set: { purgedAt: new Date() }, $unset: { "reporter.name": "", "reporter.contact": "" } });
  }
  await s.inbox.updateMany({ status: { $ne: "pendent" }, reviewedAt: { $lt: limit }, rawText: { $ne: "" } }, { $set: { rawText: "" } });
  if (ids.length) await audit(s, "Embat", "privacitat.purga", "incidents", `${ids.length} avisos anonimitzats`);
  return ids.length;
}

export const DEFAULT_LONLAT: [number, number] = [PORT_CENTER[1], PORT_CENTER[0]];
export const labelSeverity = (n: Severity) => SEVERITIES[n].label;
export type { PhenomenonId };