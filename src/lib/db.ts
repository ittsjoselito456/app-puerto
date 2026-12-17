import "server-only";
import { GridFSBucket, MongoClient, type Db } from "mongodb";
import type {
  ApiKey, AuditEntry, Call, Change, ClimateEvent, Incident, InboxItem, IngestAttempt, IngestDocument, Notice, Org, PredictiveAlert, Reading, ReporterData, Sensor,
  User, Weather, WorkOrder, Zone, ZoneHistory,
} from "./types";
import { DEFAULT_SETTINGS, type Settings } from "./domain";

const g = globalThis as unknown as { __mongo?: Promise<MongoClient> };

function client() {
  if (!g.__mongo) {
    const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
    const c = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 5000 });
    g.__mongo = c.connect().catch((e) => {
      g.__mongo = undefined; // permet tornar-ho a provar
      throw e;
    });
  }
  return g.__mongo;
}

export interface Session { _id: string; userId: string; createdAt: Date; expiresAt: Date }

export function collections(db: Db) {
  return {
    db,
    orgs: db.collection<Org>("orgs"),
    zones: db.collection<Zone>("zones"),
    zoneHistory: db.collection<ZoneHistory>("zoneHistory"),
    users: db.collection<User>("users"),
    sessions: db.collection<Session>("sessions"),
    incidents: db.collection<Incident>("incidents"),
    /** Dades de qui avisa, separades i mínimes (RGPD). */
    reporters: db.collection<ReporterData>("reporters"),
    /** Historial de canvis camp a camp. */
    changes: db.collection<Change>("changes"),
    orders: db.collection<WorkOrder>("workOrders"),
    events: db.collection<ClimateEvent>("events"),
    notices: db.collection<Notice>("notices"),
    inbox: db.collection<InboxItem>("inbox"),
    documents: db.collection<IngestDocument>("documents"),
    attempts: db.collection<IngestAttempt>("ingestAttempts"),
    sensors: db.collection<Sensor>("sensors"),
    readings: db.collection<Reading>("readings"),
    alerts: db.collection<PredictiveAlert>("alerts"),
    calls: db.collection<Call>("calls"),
    apiKeys: db.collection<ApiKey>("apiKeys"),
    audit: db.collection<AuditEntry>("audit"),
    weather: db.collection<Weather>("weather"),
    settings: db.collection<Settings>("settings"),
    counters: db.collection<{ _id: string; n: number }>("counters"),
    bucket: new GridFSBucket(db, { bucketName: "files" }),
  };
}
export type Store = ReturnType<typeof collections>;

export async function store(): Promise<Store> {
  const c = await client();
  return collections(c.db(process.env.MONGODB_DB ?? "embat"));
}

export async function ensureIndexes(s: Store) {
  await Promise.all([
    s.incidents.createIndexes([
      { key: { loc: "2dsphere" } },
      { key: { status: 1, priority: 1, createdAt: -1 } },
      { key: { token: 1 }, unique: true },
      { key: { eventId: 1 } },
      { key: { zoneId: 1, impact: 1 } },
      { key: { orgId: 1 } },
    ]),
    s.orders.createIndexes([{ key: { incidentId: 1 } }, { key: { status: 1, createdAt: -1 } }]),
    s.events.createIndex({ phase: 1, start: -1 }),
    s.zoneHistory.createIndexes([{ key: { zoneId: 1, from: -1 } }, { key: { eventId: 1 } }]),
    s.users.createIndex({ email: 1 }, { unique: true }),
    s.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    s.notices.createIndexes([{ key: { at: -1 } }, { key: { eventId: 1 } }]),
    s.inbox.createIndexes([
      { key: { status: 1, createdAt: -1 } },
      // Evita que un agent registri dues vegades el mateix informe
      { key: { keyId: 1, externalId: 1 }, unique: true, partialFilterExpression: { externalId: { $type: "string" } } },
    ]),
    s.documents.createIndex({ status: 1, at: 1 }),
    s.attempts.createIndexes([{ key: { keyId: 1, ref: 1 }, unique: true }, { key: { last: 1 }, expireAfterSeconds: 7 * 24 * 3600 }]),
    s.changes.createIndex({ entityId: 1, at: -1 }),
    s.sensors.createIndex({ devEui: 1 }, { unique: true, partialFilterExpression: { devEui: { $type: "string" } } }),
    // Una lectura per sensor i instant: si el servidor de xarxa la reenvia, no es duplica
    s.readings.createIndexes([{ key: { sensorId: 1, at: 1 }, unique: true }, { key: { zoneId: 1, at: -1 } }]),
    s.alerts.createIndexes([{ key: { status: 1, zoneId: 1, phenomenon: 1 } }, { key: { createdAt: -1 } }]),
    s.calls.createIndex({ status: 1, startedAt: -1 }),
    s.apiKeys.createIndex({ hash: 1 }, { unique: true }),
    s.audit.createIndex({ at: -1 }),
  ]);
}

/** Codis llegibles i correlatius: INC-2026-0042 */
export async function nextCode(s: Store, prefix: "INC" | "OT" | "EP" | "ALR", date = new Date()) {
  const year = date.getFullYear();
  const r = await s.counters.findOneAndUpdate(
    { _id: `${prefix}-${year}` }, { $inc: { n: 1 } }, { upsert: true, returnDocument: "after" },
  );
  return `${prefix}-${year}-${String(r!.n).padStart(prefix === "EP" ? 2 : 4, "0")}`;
}

export async function getSettings(s: Store): Promise<Settings> {
  const doc = await s.settings.findOne({ _id: "global" });
  return { ...DEFAULT_SETTINGS, ...doc };
}
