import "server-only";
import { randomUUID } from "node:crypto";
import { MongoServerError } from "mongodb";
import { z } from "zod";
import { HttpError, audit, notFound } from "./api";
import { LEAD_H, accuracy, applyHit, hits, isHigh, matchesImpact, type AlertCore } from "./alert-rules";
import { publish } from "./bus";
import { getSettings, nextCode, type Store } from "./db";
import { IMPACTS, LEVELS, PHENOMENA, type Settings } from "./domain";
import { createNotice } from "./events";
import { fmtDateTime, fmtTime } from "./format";
import { recordChanges } from "./history";
import { METRICS, METRIC_IDS, parseUplinks, type Uplink } from "./lora";
import type { Incident, PredictiveAlert, Reading, SessionUser, Sensor } from "./types";

/**
 * La mare: xarxa de sensors LoRa del port. Mesures climàtiques locals i traçables (cada valor sap de quin
 * sensor ve i quan), que alimenten el pas 1 del pare i generen alertes predictives per llindars, sense IA.
 */
const MARE = "Embat (mare)";
const text = (n: number) => z.string().trim().max(n);

// ---------------------------------------------------------------- Registre de sensors
export const sensorSchema = z.object({
  id: z.string().trim().regex(/^[\w.:-]{2,60}$/, "Identificador de 2 a 60 caràcters, sense espais (el device_id del servidor de xarxa)"),
  devEui: z.string().trim().regex(/^[0-9A-Fa-f]{16}$/, "El DevEUI són 16 caràcters hexadecimals").nullish().transform((v) => v?.toUpperCase() ?? null),
  name: text(80).min(2, "Posa un nom al sensor"), zoneId: text(60),
  lat: z.number().min(40.9).max(41.3).nullish(), lon: z.number().min(1).max(1.5).nullish(),
  metrics: z.array(z.enum(METRIC_IDS)).min(1, "Tria què mesura"),
});
export const sensorPatchSchema = z.object({ name: text(80).min(2).optional(), zoneId: text(60).optional(), active: z.boolean().optional(), metrics: z.array(z.enum(METRIC_IDS)).min(1).optional() });

export async function createSensor(s: Store, user: SessionUser, b: z.infer<typeof sensorSchema>) {
  const zone = await s.zones.findOne({ _id: b.zoneId });
  if (!zone) throw new HttpError(422, "Tria la zona on és el sensor");
  if (await s.sensors.findOne({ $or: [{ _id: b.id }, ...(b.devEui ? [{ devEui: b.devEui }] : [])] })) throw new HttpError(409, "Ja hi ha un sensor amb aquest identificador o DevEUI");
  const doc: Sensor = {
    _id: b.id, devEui: b.devEui, name: b.name, zoneId: zone._id, lat: b.lat ?? zone.lat, lon: b.lon ?? zone.lon, metrics: b.metrics,
    active: true, lastSeenAt: null, lastValues: {}, lastSignal: null, createdAt: new Date(),
  };
  await s.sensors.insertOne(doc);
  await audit(s, user, "sensor.crea", doc._id, doc.name);
  publish({ topic: "sensors", id: doc._id });
  return doc;
}
export async function patchSensor(s: Store, user: SessionUser, id: string, b: z.infer<typeof sensorPatchSchema>) {
  const prev = await s.sensors.findOne({ _id: id });
  if (!prev) throw notFound("No s'ha trobat el sensor");
  if (b.zoneId && !(await s.zones.findOne({ _id: b.zoneId }))) throw new HttpError(422, "Aquesta zona no existeix");
  const r = await s.sensors.findOneAndUpdate({ _id: id }, { $set: b }, { returnDocument: "after" });
  await audit(s, user, "sensor.actualitza", id, Object.keys(b).join(", "));
  publish({ topic: "sensors", id });
  return r;
}

// ---------------------------------------------------------------- Lectures
/** Entrada de les lectures que envia el servidor de xarxa LoRaWAN (o un simulador). */
export async function ingestReadings(s: Store, body: unknown) {
  const { uplinks, errors } = parseUplinks(body);
  const refs = [...new Set(uplinks.flatMap((u) => u.refs))];
  const sensors = await s.sensors.find({ $or: [{ _id: { $in: refs } }, { devEui: { $in: refs.map((r) => r.toUpperCase()) } }] }).toArray();
  const find = (u: Uplink) => sensors.find((x) => u.refs.some((r) => r === x._id || r.toUpperCase() === x.devEui));
  const settings = await getSettings(s);
  const now = new Date();
  let accepted = 0, duplicates = 0;
  const alerts = new Set<string>(), ignored: string[] = [];
  for (const u of uplinks.sort((a, b) => +(a.at ?? now) - +(b.at ?? now))) {
    const sensor = find(u);
    if (!sensor) { errors.push(`${u.refs[0]}: sensor no registrat. Dona'l d'alta a Configuració > Sensors LoRa.`); continue; }
    if (!sensor.active) { errors.push(`${sensor._id}: sensor desactivat`); continue; }
    // Un rellotge avançat no pot posar lectures en el futur
    const at = u.at && +u.at <= +now + 5 * 60_000 ? u.at : now;
    const doc: Reading = { _id: randomUUID(), sensorId: sensor._id, zoneId: sensor.zoneId, at, receivedAt: now, values: u.values, network: u.network, fcnt: u.fcnt, rssi: u.rssi, snr: u.snr, gateway: u.gateway };
    try { await s.readings.insertOne(doc); } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) { duplicates++; continue; }
      throw e;
    }
    accepted++;
    ignored.push(...u.ignored.map((x) => `${sensor._id}: ${x}`));
    await s.sensors.updateOne({ _id: sensor._id, $or: [{ lastSeenAt: null }, { lastSeenAt: { $lte: at } }] }, {
      $set: { lastSeenAt: at, lastSignal: { rssi: u.rssi, snr: u.snr, gateway: u.gateway }, ...Object.fromEntries(Object.entries(u.values).map(([k, v]) => [`lastValues.${k}`, v])) },
    });
    for (const h of hits(u.values, settings.thresholds)) alerts.add(await upsertAlert(s, sensor, h, at, settings));
  }
  if (accepted) publish({ topic: "sensors" });
  return { accepted, duplicates, alerts: [...alerts], ignored, errors };
}

// ---------------------------------------------------------------- Alertes predictives
async function upsertAlert(s: Store, sensor: Sensor, h: ReturnType<typeof hits>[number], at: Date, st: Settings) {
  const now = new Date();
  // La mateixa situació (zona i fenomen) mentre dura la finestra és una sola alerta que es va actualitzant
  const prev = await s.alerts.find({ status: { $in: ["activa", "confirmada"] }, zoneId: sensor.zoneId, phenomenon: h.phenomenon, "window.to": { $gte: at } }).sort({ createdAt: -1 }).limit(1).next();
  const core = applyHit(prev ?? null, h, sensor._id, sensor.zoneId, at);
  let a: PredictiveAlert;
  if (prev) {
    const set = { level: core.level, window: core.window, origin: core.origin, peak: core.peak, updatedAt: now };
    await s.alerts.updateOne({ _id: prev._id }, { $set: set });
    if (prev.level !== core.level) await recordChanges(s, MARE, "alerta", prev._id, { level: prev.level }, { level: core.level });
    a = { ...prev, ...set };
  } else {
    a = { _id: await nextCode(s, "ALR", at), ...core, status: "activa", impactIds: [], reason: "", noticeId: null, createdAt: now, updatedAt: now, closedAt: null, closedBy: null };
    await s.alerts.insertOne(a);
    await audit(s, MARE, "alerta.crea", a._id, `${a.phenomenon} ${a.level} ${a.zoneId}`);
    await linkExisting(s, a);
  }
  // Nivell alt -> avís directe al SAC (una sola vegada per alerta; si puja de nivell, se n'envia un altre)
  if (isHigh(a.level, st.alertDirectLevel) && (!a.noticeId || (prev && prev.level !== a.level))) {
    const zone = await s.zones.findOne({ _id: a.zoneId });
    const ev = await s.events.find({ phase: { $ne: "tancat" } }).sort({ start: -1 }).limit(1).next();
    const n = await createNotice(s, MARE, {
      title: `Alerta ${LEVELS[a.level].label.toLowerCase()} dels sensors: ${PHENOMENA[a.phenomenon].label.toLowerCase()} a ${zone?.name ?? a.zoneId}`,
      body: `${METRICS[a.peak.metric].label}: ${a.peak.value} ${a.peak.unit} al sensor ${a.peak.sensorId} (${fmtTime(a.peak.at)}). Impactes previstos: ${a.predictedImpacts.map((x) => IMPACTS[x].label.toLowerCase()).join(", ")}. Finestra fins a ${fmtDateTime(a.window.to)}. Alerta ${a._id}.`,
      urgent: a.level === "vermell", orgIds: ["sac"], eventId: ev?._id ?? null, incidentId: null,
    });
    await s.alerts.updateOne({ _id: a._id }, { $set: { noticeId: n._id } });
  }
  publish({ topic: "alertes", id: a._id, nova: !prev });
  return a._id;
}

/** Un impacte avisat poc abans que el sensor ho detectés també confirma l'alerta. */
async function linkExisting(s: Store, a: PredictiveAlert) {
  const list = await s.incidents.find({ zoneId: a.zoneId, status: { $ne: "descartada" }, createdAt: { $gte: new Date(+a.window.from - LEAD_H * 3600_000), $lte: a.window.to } }, { projection: { zoneId: 1, createdAt: 1, impact: 1, phenomenon: 1 } }).toArray();
  for (const i of list) if (matchesImpact(a, i)) await confirmWith(s, a, i._id, MARE);
}

async function confirmWith(s: Store, a: Pick<PredictiveAlert, "_id" | "status" | "level">, incidentId: string, by: string) {
  const now = new Date();
  await s.alerts.updateOne({ _id: a._id }, {
    $addToSet: { impactIds: incidentId },
    ...(a.status === "activa" ? { $set: { status: "confirmada", closedAt: now, closedBy: by, reason: `Vinculada a ${incidentId}`, updatedAt: now } } : {}),
  });
  if (a.status === "activa") await recordChanges(s, by, "alerta", a._id, { status: a.status }, { status: "confirmada" });
  await s.incidents.updateOne({ _id: incidentId }, { $push: { timeline: { at: now, by, kind: "sistema", text: `Ho havia previst l'alerta ${a._id} dels sensors (nivell ${LEVELS[a.level].label.toLowerCase()})` } } });
  publish({ topic: "alertes", id: a._id });
}

/** Pas del pare després d'agrupar: si una alerta preveia aquest impacte, queda confirmada (mesura l'encert). */
export async function linkAlerts(s: Store, i: Pick<Incident, "_id" | "zoneId" | "createdAt" | "impact" | "phenomenon">) {
  const list = await s.alerts.find({ status: { $in: ["activa", "confirmada"] }, zoneId: i.zoneId, impactIds: { $ne: i._id } }).toArray();
  const hit = list.filter((a) => matchesImpact(a as AlertCore, i));
  for (const a of hit) await confirmWith(s, a, i._id, "Embat (pare)");
  return hit.map((a) => a._id);
}

/** Les alertes actives amb la finestra acabada i sense cap impacte queden descartades. */
export async function expireAlerts(s: Store) {
  const now = new Date();
  const old = await s.alerts.find({ status: "activa", "window.to": { $lt: now } }, { projection: { _id: 1 } }).toArray();
  if (!old.length) return 0;
  await s.alerts.updateMany({ _id: { $in: old.map((a) => a._id) }, status: "activa" }, { $set: { status: "descartada", closedAt: now, closedBy: MARE, reason: "La finestra s'ha acabat sense cap impacte", updatedAt: now } });
  for (const a of old) await recordChanges(s, MARE, "alerta", a._id, { status: "activa" }, { status: "descartada" });
  publish({ topic: "alertes" });
  return old.length;
}

/** Decisions del SAC: vincular-la a mà a un impacte o descartar-la. */
export const alertActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirma"), incidentId: text(30).min(1, "Tria l'impacte") }),
  z.object({ action: z.literal("descarta"), reason: text(300).min(3, "Explica per què") }),
]);
export async function alertAction(s: Store, user: SessionUser, id: string, b: z.infer<typeof alertActionSchema>) {
  const a = await s.alerts.findOne({ _id: id });
  if (!a) throw notFound("No s'ha trobat l'alerta");
  if (b.action === "confirma") {
    if (!(await s.incidents.findOne({ _id: b.incidentId }))) throw new HttpError(422, "Aquest impacte no existeix");
    if (a.status === "descartada") await s.alerts.updateOne({ _id: id }, { $set: { status: "activa" } }); // el SAC rectifica
    await confirmWith(s, { ...a, status: a.status === "descartada" ? "activa" : a.status }, b.incidentId, user.name);
  } else {
    if (a.status !== "activa") throw new HttpError(409, "Només es pot descartar una alerta activa");
    const now = new Date();
    await s.alerts.updateOne({ _id: id }, { $set: { status: "descartada", closedAt: now, closedBy: user.name, reason: b.reason, updatedAt: now } });
    await recordChanges(s, user.name, "alerta", id, { status: a.status }, { status: "descartada" });
  }
  await audit(s, user, `alerta.${b.action}`, id);
  publish({ topic: "alertes", id });
  return s.alerts.findOne({ _id: id });
}

/** Tot el que necessita la pantalla d'alertes: les recents, els sensors i l'encert. */
export async function alertsOverview(s: Store) {
  await expireAlerts(s); // per si no hi ha cap tasca periòdica (Vercel Hobby)
  const year = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const [alerts, sensors, statuses] = await Promise.all([
    s.alerts.find().sort({ status: 1, createdAt: -1 }).limit(120).toArray(),
    s.sensors.find().sort({ zoneId: 1, name: 1 }).toArray(),
    s.alerts.find({ createdAt: { $gte: year } }, { projection: { status: 1 } }).toArray(),
  ]);
  return { alerts, sensors, accuracy: accuracy(statuses.map((x) => x.status)) };
}
