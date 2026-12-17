/** Documents de MongoDB. `D` és Date al servidor i string (ISO) quan arriba al navegador. */
import type {
  AreaId, ChannelId, EconId, ImpactId, LevelId, OpStatusId, OrderStatusId, PhaseId, PhenomenonId,
  PriorityId, ReporterId, RoleId, Severity, Settings, StatusId, ThresholdId,
} from "./domain";
import type { AlertReading } from "./alert-rules";
import type { CallSuggestion } from "./fill-trucada";
import type { MetricId, Values } from "./lora";
import type { Proposal } from "./pare-rules";
import type { Issue } from "./schemas";

export interface Org { _id: string; name: string; short: string; internal: boolean; email: string; phone: string }

export interface Zone<D = Date> {
  _id: string; name: string; area: AreaId; lat: number; lon: number;
  criticality: 1 | 2 | 3; costHour: number; orgId: string;
  status: OpStatusId; statusSince: D; statusReason: string; approx?: boolean;
}

export interface ZoneHistory<D = Date> {
  _id: string; zoneId: string; status: OpStatusId; from: D; to: D | null;
  eventId: string | null; reason: string; by: string;
}

export interface User<D = Date> {
  _id: string; name: string; email: string; role: RoleId; orgId: string;
  passwordHash: string; active: boolean; demo?: boolean; createdAt: D;
}
export type SessionUser = Pick<User, "_id" | "name" | "email" | "role" | "orgId">;

export interface TimelineEntry<D = Date> {
  at: D; by: string; kind: "estat" | "nota" | "ordre" | "avis" | "sistema"; text: string; public?: boolean;
}

export interface Photo<D = Date> { id: string; name: string; by: string; at: D; stage: "inicial" | "resolucio" }

/**
 * Qui ha avisat. Al document de la incidència només hi ha el tipus i l'idioma (dades no personals).
 * El nom i el contacte són a la col·lecció `reporters`, separada i mínima (RGPD), i només s'hi afegeixen
 * a la resposta de l'API per a qui té permís per veure dades personals.
 */
export interface ReporterInfo { kind: ReporterId; lang: string; name?: string; contact?: string }
export interface ReporterData<D = Date> { _id: string /* = id de la incidència */; name: string; contact: string; createdAt: D }

/** Una mesura climàtica completada pel pare: sempre amb valor, font i hora. */
export interface ClimateValue<D = Date> { param: string; label: string; value: string; unit: string; source: "APT" | "Puertos del Estado" | "LoRa"; sourceId: string; at: D }
export interface IncidentClimate<D = Date> { at: D; values: ClimateValue<D>[]; reported: Record<string, string>; missing: string[]; completedAt: D }
/** El que el pare no ha pogut decidir sol: ho ha de mirar el SAC. */
export interface IncidentReview { duplicates: { id: string; sim: number | null }[]; event: { candidates: string[]; reason: string } | null }

export interface Incident<D = Date> {
  _id: string; token: string; title: string; description: string;
  impact: ImpactId; phenomenon: PhenomenonId | null;
  zoneId: string; loc: { type: "Point"; coordinates: [number, number] }; place: string;
  severity: Severity; priority: PriorityId; score: number; status: StatusId;
  danger: boolean; blocks: boolean;
  eventId: string | null; orgId: string | null; partners: string[];
  reporter: ReporterInfo;
  channel: ChannelId; confirmations: number; photos: Photo<D>[];
  econ: { type: EconId; cost: number | null };
  /** Quan va passar. */ createdAt: D; /** Quan ens va arribar: d'aquí compten els terminis. */ registeredAt: D; ackAt: D | null; startedAt: D | null; resolvedAt: D | null; closedAt: D | null;
  dueAck: D; dueResolve: D;
  resolution: string; mergedInto: string | null;
  timeline: TimelineEntry<D>[];
  ai: { agent: string; confidence: number; inboxId: string; sources?: string[] } | null;
  /** Camps del mòdul d'IA. Opcionals: les incidències d'abans no en tenen. */
  climate?: IncidentClimate<D> | null; review?: IncidentReview | null; workOrderId?: string | null;
  purgedAt: D | null; updatedAt: D; demo?: boolean;
}

export interface WorkOrder<D = Date> {
  _id: string; incidentId: string; title: string; orgId: string; zoneId: string; priority: PriorityId;
  status: OrderStatusId; crew: string; steps: { text: string; done: boolean }[];
  hours: number | null; cost: number | null; notes: string;
  rosmiman: { ref: string; exportedAt: D | null };
  createdAt: D; createdBy: string; startedAt: D | null; doneAt: D | null; demo?: boolean;
}

export interface EventTask { id: string; phase: PhaseId; text: string; orgId: string; done: boolean; doneBy: string | null; doneAt: string | null }

export interface ClimateEvent<D = Date> {
  _id: string; name: string; phenomenon: PhenomenonId; level: LevelId; phase: PhaseId;
  start: D; end: D | null; params: Record<string, string>; zones: string[];
  tasks: EventTask[]; phases: { phase: PhaseId; at: D }[]; log: TimelineEntry<D>[];
  responsible: string; lessons: string; createdAt: D; demo?: boolean;
}

export interface Notice<D = Date> {
  _id: string; eventId: string | null; incidentId: string | null; title: string; body: string;
  urgent: boolean; orgIds: string[]; by: string; at: D;
  acks: { orgId: string; by: string; at: D }[];
  email: "enviat" | "no_configurat" | "error"; demo?: boolean;
}

export interface InboxPayload {
  title: string; description: string; impact: ImpactId; phenomenon: PhenomenonId | null;
  zoneId: string | null; lat: number | null; lon: number | null; place: string;
  severity: Severity | null; danger: boolean; blocks: boolean; occurredAt: string | null;
  econ: { type: EconId; cost: number | null } | null; params: Record<string, string>;
}
export interface InboxItem<D = Date> {
  _id: string; status: "pendent" | "acceptada" | "rebutjada"; agent: string; keyId: string | null;
  confidence: number; rawText: string; externalId: string | null; documentId: string | null;
  payload: InboxPayload; photos: string[]; missing: string[]; duplicates: string[];
  createdAt: D; reviewedBy: string | null; reviewedAt: D | null; incidentId: string | null; example: boolean;
  /** Camps de control de l'esquema comú i resultat de la barrera i del pare. Opcionals per als informes d'abans. */
  channel?: ChannelId | null; receivedAt?: D | null; sources?: string[];
  validation?: { ok: boolean; attempts: number; issues: Issue[] };
  similar?: { id: string; sim: number | null }[]; proposal?: Proposal | null;
}
/** Intents fallits d'un fill a la barrera, per tornar-li l'informe com a màxim MAX_RETRIES vegades. */
export interface IngestAttempt<D = Date> { _id: string; keyId: string; ref: string; attempts: number; issues: Issue[]; first: D; last: D }

export interface IngestDocument<D = Date> {
  _id: string; fileId: string; name: string; type: string; size: number; note: string;
  status: "pendent" | "en_proces" | "processat" | "error";
  by: string; at: D; claimedBy: string | null; claimedAt: D | null; results: number; error: string;
}

export interface ApiKey<D = Date> {
  _id: string; name: string; prefix: string; hash: string; createdAt: D; createdBy: string;
  lastUsedAt: D | null; calls: number; revokedAt: D | null;
}

export interface AuditEntry<D = Date> { _id: string; at: D; by: string; userId: string | null; action: string; target: string; detail: string }

/** Historial de canvis camp a camp: mai es perd el valor anterior. */
export interface Change<D = Date> { _id: string; at: D; by: string; entity: "incidencia" | "alerta" | "ordre" | "informe"; entityId: string; field: string; from: string; to: string }

// ---------------------------------------------------------------- Mare: xarxa LoRa i alertes predictives
export interface Sensor<D = Date> {
  _id: string; devEui: string | null; name: string; zoneId: string; lat: number; lon: number; metrics: MetricId[];
  active: boolean; lastSeenAt: D | null; lastValues: Values; lastSignal: { rssi: number | null; snr: number | null; gateway: string | null } | null;
  createdAt: D; demo?: boolean;
}
export interface Reading<D = Date> {
  _id: string; sensorId: string; zoneId: string; at: D; receivedAt: D; values: Values;
  network: "ttn" | "chirpstack" | "generic" | "demo"; fcnt: number | null; rssi: number | null; snr: number | null; gateway: string | null; demo?: boolean;
}
export type AlertStatus = "activa" | "confirmada" | "descartada";
export interface PredictiveAlert<D = Date> {
  _id: string; phenomenon: ThresholdId; predictedImpacts: ImpactId[]; zoneId: string; level: LevelId;
  window: { from: D; to: D }; origin: { sensorIds: string[]; readings: AlertReading<D>[] }; peak: AlertReading<D>;
  status: AlertStatus; impactIds: string[]; reason: string; noticeId: string | null;
  createdAt: D; updatedAt: D; closedAt: D | null; closedBy: string | null; demo?: boolean;
}

export interface WeatherHour { t: string; gust: number; rain: number; temp: number; wave: number | null }
export interface Weather<D = Date> {
  _id: "actual"; fetchedAt: D; source: string; live: boolean;
  now: { temp: number; wind: number; gust: number; dir: number; rain: number; wave: number | null; wavePeriod: number | null };
  hours: WeatherHour[];
}

export interface Bootstrap {
  user: SessionUser; orgs: Org[]; zones: Zone<string>[]; settings: Settings;
  activeEvent: ClimateEvent<string> | null; counts: { noves: number; safata: number; avisos: number; ordres: number; alertes: number; trucades: number };
  demo: boolean; publicUrl: string;
  /** "sse": canvis a l'instant (un sol servidor). "polling": es consulta cada pocs segons (Vercel i altres serverless). */
  realtime: "sse" | "polling";
}

// ---------------------------------------------------------------- FILL TRUCADA: trucades transcrites en directe
export interface CallSegment<D = Date> { seq: number; text: string; confidence: number | null; at: D }
export interface Call<D = Date> {
  _id: string /* CallSid de Twilio */; caller: string; to: string; status: "en_curs" | "acabada";
  startedAt: D; endedAt: D | null; lang: string;
  /** Frases ja definitives de qui truca i la que està dient ara mateix. */
  segments: CallSegment<D>[]; partial: string; error: string;
  /** El que el fill en treu mentre parla (per regles) i, en penjar, el que s'ha enviat a la barrera. */
  suggestion: CallSuggestion | null; extractedBy: "ia" | "regles" | null;
  incidentId: string | null; inboxId: string | null; purgedAt: D | null; demo?: boolean;
}
