import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "./auth";
import { ORGS, ZONES } from "./catalog";
import type { Store } from "./db";
import {
  DEFAULT_SETTINGS, IMPACTS, PHENOMENA, priorityOf, priorityScore, protocolFor,
  type ChannelId, type EconId, type ImpactId, type LevelId, type OpStatusId, type PhaseId, type PhenomenonId, type ReporterId, type RoleId, type Severity, type StatusId,
} from "./domain";
import { applyHit, hits, matchesImpact, type AlertCore } from "./alert-rules";
import { climateFor } from "./climate";
import { newToken } from "./incidents";
import type { MetricId, Values } from "./lora";
import type { ClimateEvent, Incident, Notice, PredictiveAlert, Reading, Sensor, TimelineEntry, User, WorkOrder, ZoneHistory } from "./types";

/** Catàleg imprescindible. Només afegeix el que falta; mai trepitja canvis de l'equip. */
export async function seedBase(s: Store) {
  const now = new Date();
  await s.orgs.bulkWrite(ORGS.map((o) => ({ updateOne: { filter: { _id: o._id }, update: { $setOnInsert: o }, upsert: true } })));
  await s.zones.bulkWrite(ZONES.map((z) => ({ updateOne: { filter: { _id: z._id }, update: { $setOnInsert: { ...z, statusSince: now } }, upsert: true } })));
  const { _id, ...rest } = DEFAULT_SETTINGS;
  await s.settings.updateOne({ _id }, { $setOnInsert: { ...rest, weatherMode: process.env.DEMO_MODE === "true" ? "simulada" : "real" } }, { upsert: true });
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD && ADMIN_PASSWORD.length >= 10 && !(await s.users.findOne({ email: ADMIN_EMAIL.toLowerCase() }))) {
    await s.users.insertOne({
      _id: randomUUID(), name: "Administració", email: ADMIN_EMAIL.toLowerCase(), role: "admin", orgId: "sac",
      passwordHash: await hashPassword(ADMIN_PASSWORD), active: true, createdAt: now,
    });
  }
}

const DEMO_USERS: [string, string, RoleId, string][] = [
  ["Coordinació SAC", "coordinacio@demo.local", "coordinacio", "sac"],
  ["Cap de manteniment", "manteniment@demo.local", "operatiu", "manteniment"],
  ["Policia Portuària", "policia@demo.local", "operatiu", "policia"],
  ["Ajuntament de Tarragona", "ajuntament@demo.local", "extern", "ajuntament"],
  ["Direcció del Port", "direccio@demo.local", "direccio", "sac"],
  ["Administració", "admin@demo.local", "admin", "sac"],
];

interface SeedEvent { name: string; ph: PhenomenonId; level: LevelId; start: Date; hours: number | null; phase: PhaseId; params: Record<string, string>; lessons: string; zones: [zone: string, status: OpStatusId, fromH: number, toH: number | null, reason: string][] }
interface SeedInc {
  z: string; im: ImpactId; sev: Severity; danger?: boolean; blocks?: boolean; title: string; desc: string; who?: ReporterId; ch?: ChannelId;
  at: number; ack?: number; res?: number; st?: StatusId; org?: string; partners?: string[]; econ?: [EconId, number]; fix?: string; conf?: number; off?: [number, number]; rosmiman?: string; stepsDone?: number; crew?: string; hours?: number; work?: number;
}

export async function clearDemo(s: Store) {
  await Promise.all([s.incidents, s.orders, s.events, s.notices, s.zoneHistory, s.inbox, s.documents, s.counters, s.audit, s.reporters, s.changes, s.attempts, s.alerts, s.readings].map((c) => (c as Store["incidents"]).deleteMany({})));
  await s.sensors.deleteMany({ demo: true });
  await s.zones.updateMany({}, { $set: { status: "operatiu", statusReason: "", statusSince: new Date() } });
}

/**
 * Dades de demostració. El repte cita sis emergències el 2026 i quatre tipus d'afectació;
 * dates, imports i noms d'aquí són inventats per poder ensenyar l'aplicació.
 */
export async function seedDemo(s: Store) {
  const pass = process.env.DEMO_PASSWORD || randomBytes(18).toString("base64url");
  for (const [name, email, role, orgId] of DEMO_USERS) {
    if (await s.users.findOne({ email })) continue;
    await s.users.insertOne({ _id: randomUUID(), name, email, role, orgId, passwordHash: await hashPassword(pass), active: true, demo: true, createdAt: new Date() } satisfies User);
  }
  if (await s.events.countDocuments()) return;

  const now = new Date();
  const H = 3600_000;
  const ago = (h: number) => new Date(+now - h * H);
  const year = now.getFullYear();
  // Els episodis passats es mantenen dins l'any en curs i sempre abans d'avui
  const yearStart = +new Date(Date.UTC(year, 0, 1));
  const span = Math.max(+now - yearStart, 40 * 24 * H);
  const past = (fraction: number, hour: number) => { const d = new Date(+now - span + span * fraction); d.setUTCHours(hour, 10, 0, 0); return d; };

  const data: { ev: SeedEvent; inc: SeedInc[] }[] = [
    {
      ev: {
        name: "Temporal de mestral", ph: "vent", level: "taronja", start: past(0.055, 5), hours: 46, phase: "tancat",
        params: { intensitat: "64", ratxa: "103", direccio: "NO" }, lessons: "L'arbrat del Moll de Costa necessita una revisió anual abans de l'hivern.",
        zones: [["moll-costa", "aturat", 2, 19, "Arbres caiguts"], ["moll-castella", "limitat", 1, 22, "Grues aturades pel vent"], ["moll-arago", "limitat", 3, 17, "Grues aturades pel vent"]],
      },
      inc: [
        { z: "moll-costa", im: "arbre", sev: 4, danger: true, blocks: true, title: "Pi caigut davant del Tinglado 2", desc: "Un pi gros ha caigut sobre el passeig i talla el pas de vianants.", at: 2.2, ack: 38, res: 9, econ: ["mixt", 4200], fix: "Arbre retirat i paviment reparat.", conf: 4, work: 1350, hours: 14 },
        { z: "moll-costa", im: "mobiliari", sev: 2, title: "Tanques tombades al passeig", desc: "Tres tanques i un panell informatiu a terra.", at: 3, ack: 95, res: 20, econ: ["danys", 900], fix: "Tanques fixades de nou.", work: 260, hours: 4 },
        { z: "moll-castella", im: "moll", sev: 4, blocks: true, title: "Amarra trencada en un vaixell de graner", desc: "S'ha trencat un través de popa. Es demana remolcador.", who: "treballador", ch: "telefon", at: 4, ack: 12, res: 5, econ: ["interrupcio", 11500], fix: "Amarres doblades amb el vaixell assegurat.", work: 800, hours: 9 },
        { z: "serrallo", im: "arbre", sev: 2, title: "Branca sobre un cotxe aparcat", desc: "Branca mitjana caiguda sobre un vehicle.", at: 7, ack: 70, res: 13, econ: ["danys", 1800], fix: "Branca retirada.", work: 180, hours: 3 },
      ],
    },
    {
      ev: {
        name: "Pluges intenses de primavera", ph: "pluja", level: "taronja", start: past(0.23, 3), hours: 31, phase: "tancat",
        params: { acumulada: "88", intensitat: "46" }, lessons: "Cal netejar els embornals dels Ponts Petxina abans de cada avís de pluja.",
        zones: [["ponts-petxina", "aturat", 1.5, 14, "Pas inundat"], ["passeig-independencia", "limitat", 2, 11, "Aigua a la calçada"]],
      },
      inc: [
        { z: "ponts-petxina", im: "inundacio", sev: 4, danger: true, blocks: true, title: "Ponts Petxina inundats", desc: "Uns 40 cm d'aigua sota els ponts. Hi ha un cotxe aturat.", at: 1.4, ack: 41, res: 12, econ: ["mixt", 6800], fix: "Aigua bombada i embornals nets.", conf: 11, partners: ["ajuntament", "policia"], work: 2100, hours: 22 },
        { z: "passeig-independencia", im: "inundacio", sev: 3, blocks: true, title: "Passeig Independència amb aigua", desc: "El carril dret no es pot fer servir.", at: 2.1, ack: 52, res: 9, econ: ["interrupcio", 1900], fix: "Embornals desembussats.", conf: 6, org: "ajuntament", partners: ["manteniment"], work: 640, hours: 7 },
        { z: "acces-eix", im: "via", sev: 3, blocks: true, title: "Cues a l'Eix Transversal per aigua", desc: "Retenció de camions d'uns 800 m.", who: "apt", ch: "intern", at: 3, ack: 9, res: 6, econ: ["sobrecost", 3200], fix: "Desviament retirat.", work: 0, hours: 5 },
      ],
    },
    {
      ev: {
        name: "Calamarsada de maig", ph: "calamarsa", level: "vermell", start: past(0.4, 15), hours: 27, phase: "tancat",
        params: { diametre: "38" }, lessons: "Falta un inventari de claraboies i cobertes sensibles per prioritzar inspeccions.",
        zones: [["moll-arago", "aturat", 0.5, 13, "Cobertes perforades"], ["moll-castella", "limitat", 0.5, 20, "Magatzems en revisió"]],
      },
      inc: [
        { z: "moll-arago", im: "edifici", sev: 5, danger: true, blocks: true, title: "Coberta d'un magatzem de cereal perforada", desc: "Entra aigua sobre la mercaderia. Claraboies trencades.", who: "treballador", ch: "telefon", at: 0.6, ack: 11, res: 21, econ: ["mixt", 48500], fix: "Coberta provisional instal·lada i mercaderia protegida.", partners: ["terminals"], work: 9800, hours: 64 },
        { z: "moll-castella", im: "edifici", sev: 4, blocks: true, title: "Claraboies trencades en dues naus", desc: "Vidres a terra dins de la zona de treball.", who: "treballador", ch: "correu", at: 1.2, ack: 27, res: 19, econ: ["danys", 16200], fix: "Claraboies substituïdes.", work: 3900, hours: 31 },
        { z: "moll-andalusia", im: "fauna", sev: 2, title: "Gavines mortes a l'esplanada", desc: "N'hi ha una vintena.", who: "treballador", at: 2.3, ack: 64, res: 8, econ: ["sobrecost", 350], fix: "Recollides amb protecció i comunicades.", work: 210, hours: 4 },
        { z: "moll-costa", im: "fauna", sev: 2, title: "Ocells morts al passeig", desc: "Diversos ocells morts prop dels bancs.", at: 3.1, ack: 110, res: 10, econ: ["sobrecost", 200], fix: "Zona neta.", conf: 3, work: 120, hours: 2 },
      ],
    },
    {
      ev: {
        name: "Onada de calor de juliol", ph: "temperatura", level: "taronja", start: past(0.57, 10), hours: 98, phase: "tancat",
        params: { maxima: "39", minima: "26" }, lessons: "Els punts d'aigua s'han de muntar abans de la temporada de creuers.",
        zones: [["moll-costa", "limitat", 2, 60, "Activitats a l'aire lliure suspeses"]],
      },
      inc: [
        { z: "moll-costa", im: "persones", sev: 3, danger: true, title: "No hi ha aigua potable al Moll de Costa", desc: "La font no raja i hi ha molta gent gran esperant.", at: 3, ack: 58, res: 16, econ: ["sobrecost", 1400], fix: "Dos punts d'aigua temporals.", conf: 8, work: 900, hours: 8 },
        { z: "acces-eix", im: "persones", sev: 3, title: "Transportistes sense ombra a la cua", desc: "Espera de més d'una hora al sol.", who: "treballador", ch: "qr", at: 5, ack: 130, res: 27, econ: ["sobrecost", 2600], fix: "Carpa i aigua a la zona d'espera.", conf: 5, work: 1700, hours: 12 },
        { z: "moll-quimica", im: "electric", sev: 4, blocks: true, title: "Quadre elèctric aturat per sobreescalfament", desc: "Sense enllumenat ni endolls al tram B.", who: "apt", ch: "intern", at: 26, ack: 8, res: 7, econ: ["mixt", 5400], fix: "Ventilació reparada i servei restablert.", work: 1450, hours: 11 },
      ],
    },
    {
      ev: {
        name: "Aiguats de tardor", ph: "pluja", level: "vermell", start: past(0.83, 1), hours: 52, phase: "tancat",
        params: { acumulada: "142", intensitat: "71" }, lessons: "Cal un sensor de nivell als Ponts Petxina: el primer avís va arribar 40 minuts tard.",
        zones: [["ponts-petxina", "aturat", 0.7, 26, "Pas inundat"], ["passeig-independencia", "aturat", 1, 15, "Calçada inundada"], ["acces-eix", "limitat", 2, 13, "Desviament de camions"], ["moll-reus", "limitat", 4, 18, "Esplanada amb aigua"]],
      },
      inc: [
        { z: "ponts-petxina", im: "inundacio", sev: 5, danger: true, blocks: true, title: "Ponts Petxina: gairebé un metre d'aigua", desc: "Pas completament tallat. Un vehicle atrapat sense ocupants.", at: 0.6, ack: 19, res: 23, econ: ["mixt", 14800], fix: "Bombament, neteja de fang i reobertura.", conf: 17, partners: ["ajuntament", "policia", "emergencies"], work: 4300, hours: 41 },
        { z: "passeig-independencia", im: "inundacio", sev: 4, blocks: true, title: "Passeig Independència tallat", desc: "L'aigua arriba a les voreres.", at: 1, ack: 24, res: 13, econ: ["interrupcio", 3700], fix: "Calçada neta i oberta.", conf: 9, org: "ajuntament", partners: ["policia", "manteniment"], work: 1150, hours: 16 },
        { z: "moll-reus", im: "inundacio", sev: 3, title: "Esplanada del Moll de Reus amb aigua", desc: "Mercaderia general a risc de mullar-se.", who: "treballador", ch: "qr", at: 4, ack: 33, res: 15, econ: ["danys", 5200], fix: "Aigua evacuada i palets elevats.", work: 780, hours: 10 },
        { z: "moll-costa", im: "electric", sev: 3, title: "Fanals apagats al Moll de Costa", desc: "Tot el passeig a les fosques.", at: 18, ack: 48, res: 22, econ: ["danys", 1600], fix: "Diferencial substituït.", conf: 2, work: 520, hours: 6 },
        { z: "serrallo", im: "contaminacio", sev: 3, title: "Residus arrossegats a la dàrsena", desc: "Canyes i plàstics flotant davant dels amarradors.", who: "treballador", ch: "telefon", at: 20, ack: 75, res: 30, econ: ["sobrecost", 2900], fix: "Residus retirats de la làmina d'aigua.", work: 1600, hours: 18 },
      ],
    },
    {
      ev: {
        name: "Temporal de llevant", ph: "vent", level: "taronja", start: ago(9.3), hours: null, phase: "emergencia",
        params: { intensitat: "61", ratxa: "96", direccio: "E" }, lessons: "",
        zones: [["dic-llevant", "aturat", 0.4, null, "Onades per sobre de l'espatller"], ["moll-costa", "limitat", 2.1, null, "Pas tancat sota l'arbrat"], ["moll-andalusia", "limitat", 3.2, null, "Grues aturades pel vent"], ["moll-arago", "aturat", 3, 6.4, "Grues aturades pel vent"], ["moll-arago", "limitat", 6.4, null, "Una grua operativa de dues"], ["moll-castella", "limitat", 2.6, 7.1, "Grues aturades pel vent"], ["port-esportiu", "limitat", 4, null, "Passeig tancat"]],
      },
      inc: [
        { z: "moll-castella", im: "ferrocarril", sev: 4, danger: true, blocks: true, title: "Senyal ferroviari caigut al Moll de Castella", desc: "El semàfor del ramal ha quedat tombat sobre la via. Trens aturats.", who: "treballador", ch: "qr", at: 8.15, st: "nova", conf: 2, off: [0.0005, -0.0009] },
        { z: "moll-costa", im: "arbre", sev: 4, danger: true, blocks: true, title: "Pi caigut al Moll de Costa", desc: "Ha caigut davant del Tinglado 3 i n'hi ha un altre que es belluga.", at: 5.6, ack: 12, st: "en_curs", conf: 7, partners: ["policia", "portciutat", "ajuntament"], off: [0.0003, -0.0005], stepsDone: 2, crew: "Equip verd 1", rosmiman: "RM-48211" },
        { z: "moll-andalusia", im: "moll", sev: 5, danger: true, blocks: true, title: "Defenses trencades al Moll d'Andalusia", desc: "Dues defenses arrencades. El vaixell pica contra el moll.", who: "treballador", ch: "telefon", at: 4.8, ack: 9, st: "en_curs", partners: ["manteniment", "terminals"], stepsDone: 2, crew: "Guàrdia d'operacions", rosmiman: "RM-48207" },
        { z: "port-esportiu", im: "mobiliari", sev: 3, danger: true, title: "Tendals i cadires volant al Port Esportiu", desc: "Hi ha elements de terrasses al mig del passeig.", at: 7.9, st: "nova", conf: 1 },
        { z: "ponts-petxina", im: "inundacio", sev: 3, blocks: true, title: "Comença a entrar aigua als Ponts Petxina", desc: "Un pam d'aigua al costat mar. Encara es passa a poc a poc.", at: 8.9, st: "nova", conf: 3 },
        { z: "dic-llevant", im: "via", sev: 4, blocks: true, title: "Vial del Dic de Llevant tallat", desc: "Pedra i sorra a la calçada per l'onatge.", who: "apt", ch: "intern", at: 2.4, ack: 6, st: "validada", partners: ["manteniment"], rosmiman: "" },
        { z: "moll-arago", im: "edifici", sev: 3, title: "Xapa solta en una nau del Moll d'Aragó", desc: "La xapa del ràfec nord pot caure.", who: "treballador", ch: "qr", at: 6.2, ack: 31, st: "validada", partners: ["terminals"] },
        { z: "serrallo", im: "electric", sev: 2, title: "Fanal inclinat al Serrallo", desc: "Es mou amb el vent, al costat de la llotja.", at: 7.2, ack: 44, st: "validada", partners: ["ajuntament"] },
        { z: "acces-eix", im: "mobiliari", sev: 3, blocks: true, title: "Panell de trànsit caigut a l'Eix Transversal", desc: "Ocupava el carril d'entrada de camions.", who: "apt", ch: "intern", at: 3.4, ack: 5, res: 2.6, st: "resolta", econ: ["danys", 2400], fix: "Panell retirat i carril obert. Falta reposar-lo.", crew: "Brigada 2", work: 420, hours: 5, rosmiman: "RM-48203" },
        { z: "moll-costa", im: "mobiliari", sev: 2, title: "Tanques tombades a la Plaça dels Carros", desc: "Quatre tanques a terra.", at: 3.9, ack: 22, res: 1.9, st: "tancada", econ: ["danys", 300], fix: "Tanques retirades fins que passi el temporal.", work: 90, hours: 2, rosmiman: "RM-48205" },
      ],
    },
  ];

  const orgName = new Map(ORGS.map((o) => [o._id, o.name]));
  const zoneOf = new Map(ZONES.map((z) => [z._id, z]));
  const incidents: Incident[] = [], orders: WorkOrder[] = [], events: ClimateEvent[] = [], history: ZoneHistory[] = [];
  let nOt = 0;

  for (const [ei, { ev, inc }] of data.entries()) {
    const eid = `EP-${year}-${String(ei + 1).padStart(2, "0")}`;
    const t0 = +ev.start;
    const end = ev.hours ? new Date(t0 + ev.hours * H) : null;
    const closed = ev.phase === "tancat";
    const at = (h: number) => new Date(t0 + h * H);
    const tasks = protocolFor(ev.ph).map((t) => {
      const done = closed || t.phase === "vigilancia" || (t.phase === "emergencia" && /grues|15 minuts/.test(t.text));
      return done ? { ...t, done, doneBy: "Coordinació SAC", doneAt: at(t.phase === "vigilancia" ? -2 : 1.5).toISOString() } : t;
    });
    const phases: ClimateEvent["phases"] = [{ phase: "vigilancia", at: ev.start }, { phase: "emergencia", at: at(0.5) }];
    if (end) phases.push({ phase: "recuperacio", at: at(ev.hours! * 0.45) }, { phase: "tancat", at: end });
    const log: TimelineEntry[] = [{ at: ev.start, by: "Coordinació SAC", kind: "estat", text: `Episodi obert en fase de vigilància, nivell ${ev.level}` }, { at: at(0.5), by: "Coordinació SAC", kind: "estat", text: "Fase: Emergència" }];
    for (const [zoneId, status, a, b, reason] of ev.zones) {
      history.push({ _id: randomUUID(), zoneId, status, from: at(a), to: b === null ? null : at(b), eventId: eid, reason, by: "Operacions" });
      log.push({ at: at(a), by: "Operacions", kind: "estat", text: `${zoneOf.get(zoneId)!.name}: ${status === "aturat" ? "aturada" : "limitada"} (${reason})` });
      if (b === null) await s.zones.updateOne({ _id: zoneId }, { $set: { status, statusSince: at(a), statusReason: reason } });
      else if (!ev.zones.some((x) => x[0] === zoneId && x[2] === b)) log.push({ at: at(b), by: "Operacions", kind: "estat", text: `${zoneOf.get(zoneId)!.name}: operativa` });
    }
    if (end) log.push({ at: end, by: "Coordinació SAC", kind: "estat", text: "Fase: Tancat" });
    events.push({
      _id: eid, name: `${ev.name}${closed ? "" : ` de ${now.toLocaleDateString("ca-ES", { month: "long" })}`}`, phenomenon: ev.ph, level: ev.level, phase: ev.phase, start: ev.start, end,
      params: ev.params, zones: [...new Set(ev.zones.map((x) => x[0]))], tasks, phases, log: log.sort((a, b) => +a.at - +b.at), responsible: "Coordinació SAC", lessons: ev.lessons, createdAt: ev.start, demo: true,
    });

    for (const x of [...inc].sort((a, b) => a.at - b.at)) {
      const id = `INC-${year}-${String(incidents.length + 1).padStart(4, "0")}`;
      const z = zoneOf.get(x.z)!;
      const created = at(x.at), ack = x.ack != null ? new Date(+created + x.ack * 60_000) : null;
      const resolved = x.res != null ? new Date(+created + x.res * H) : null;
      const status: StatusId = x.st ?? "tancada";
      const started = ack && status !== "validada" && status !== "nova" ? new Date(+ack + 14 * 60_000) : null;
      const closedAt = status === "tancada" && resolved ? new Date(Math.min(+resolved + 1.5 * H, +now - 60_000)) : null;
      const pi = { severity: x.sev, criticality: z.criticality, danger: !!x.danger, blocks: !!x.blocks };
      const pr = priorityOf(pi), sla = DEFAULT_SETTINGS.sla[pr], org = status === "nova" ? null : (x.org ?? IMPACTS[x.im].org);
      const tl: TimelineEntry[] = [{ at: created, by: x.who === "apt" ? "Policia Portuària" : "Formulari", kind: "estat", text: "Avís rebut", public: true }];
      if (ack) tl.push({ at: ack, by: "Coordinació SAC", kind: "estat", text: `Assignada a ${orgName.get(org!)} amb prioritat ${pr}` }, { at: ack, by: "Embat", kind: "estat", text: "Avís comprovat. Ja té un equip assignat.", public: true });
      if (started) tl.push({ at: started, by: orgName.get(org!)!, kind: "estat", text: "Actuació iniciada", public: true });
      if (resolved) tl.push({ at: resolved, by: orgName.get(org!)!, kind: "estat", text: "Incidència resolta", public: true }, { at: resolved, by: orgName.get(org!)!, kind: "nota", text: x.fix ?? "" });
      if (closedAt) tl.push({ at: closedAt, by: "Coordinació SAC", kind: "estat", text: "Comprovada i tancada", public: true });
      incidents.push({
        _id: id, token: newToken(), title: x.title, description: x.desc, impact: x.im, phenomenon: ev.ph, zoneId: x.z, place: "",
        loc: { type: "Point", coordinates: [z.lon + (x.off?.[1] ?? ((incidents.length * 37) % 11 - 5) * 0.00012), z.lat + (x.off?.[0] ?? ((incidents.length * 53) % 9 - 4) * 0.0001)] },
        severity: x.sev, priority: pr, score: priorityScore(pi), status, danger: !!x.danger, blocks: !!x.blocks, eventId: eid, orgId: org, partners: x.partners ?? [],
        reporter: { kind: x.who ?? "ciutadania", lang: "ca" }, channel: x.ch ?? "web", confirmations: x.conf ?? 0, photos: [],
        econ: { type: x.econ?.[0] ?? "cap", cost: x.econ?.[1] ?? null }, createdAt: created, registeredAt: created, ackAt: ack, startedAt: started, resolvedAt: resolved, closedAt,
        dueAck: new Date(+created + sla.ack * 60_000), dueResolve: new Date(+created + sla.resolve * 60_000),
        resolution: x.fix ?? "", mergedInto: null, timeline: tl.sort((a, b) => +a.at - +b.at), ai: null, purgedAt: null, updatedAt: closedAt ?? resolved ?? started ?? ack ?? created, demo: true,
      });
      if (org) {
        const done = !!resolved, steps = IMPACTS[x.im].steps.map((t, k) => ({ text: t, done: done || k < (x.stepsDone ?? 0) }));
        orders.push({
          _id: `OT-${year}-${String(++nOt).padStart(4, "0")}`, incidentId: id, title: x.title, orgId: org, zoneId: x.z, priority: pr, status: done ? "feta" : started ? "en_curs" : "pendent",
          crew: x.crew ?? "", steps, hours: x.hours ?? null, cost: x.work ?? null, notes: "", rosmiman: { ref: x.rosmiman ?? (closed ? `RM-${46100 + nOt * 7}` : ""), exportedAt: closed || x.rosmiman ? ack : null },
          createdAt: ack!, createdBy: "Coordinació SAC", startedAt: started, doneAt: resolved, demo: true,
        });
      }
    }
  }
  const active = events[events.length - 1];
  const notices: Notice[] = [
    { _id: randomUUID(), eventId: active._id, incidentId: null, title: `Emergència per ${PHENOMENA.vent.label.toLowerCase()}: nivell taronja`, body: "Ratxes de més de 90 km/h previstes fins a la nit. Atureu les grues i tanqueu els passeigs arbrats.", urgent: true, orgIds: ["policia", "operacions", "terminals", "portciutat", "ajuntament", "manteniment"], by: "Coordinació SAC", at: ago(8.7), acks: [{ orgId: "policia", by: "Policia Portuària", at: ago(8.6) }, { orgId: "operacions", by: "Operacions", at: ago(8.5) }, { orgId: "portciutat", by: "Port-Ciutat", at: ago(8.1) }, { orgId: "terminals", by: "Terminals", at: ago(7.9) }], email: "no_configurat", demo: true },
    { _id: randomUUID(), eventId: active._id, incidentId: null, title: "Tall del Dic de Llevant", body: "Accés tancat a vehicles i vianants fins a nova ordre.", urgent: false, orgIds: ["policia", "operacions", "ajuntament", "terminals"], by: "Policia Portuària", at: ago(6.8), acks: [{ orgId: "policia", by: "Policia Portuària", at: ago(6.8) }, { orgId: "operacions", by: "Operacions", at: ago(6.5) }, { orgId: "ajuntament", by: "Ajuntament de Tarragona", at: ago(6.1) }], email: "no_configurat", demo: true },
  ];
  await s.events.insertMany(events);
  await s.incidents.insertMany(incidents);
  await s.orders.insertMany(orders);
  await s.zoneHistory.insertMany(history);
  await s.notices.insertMany(notices);
  const nAlerts = await seedMare(s, incidents, active.start, now);
  if (orders.length) await s.incidents.bulkWrite(orders.map((o) => ({ updateOne: { filter: { _id: o.incidentId }, update: { $set: { workOrderId: o._id } } } })));
  // Pas 1 del pare sobre les dades de demostració: valor + font + hora dels sensors
  for (const i of incidents.filter((x) => x.eventId === active._id || (x.zoneId === "ponts-petxina" && x.severity === 5))) {
    await s.incidents.updateOne({ _id: i._id }, { $set: { climate: await climateFor(s, i) } });
  }
  for (const [prefix, n] of [["EP", events.length], ["INC", incidents.length], ["OT", orders.length], ["ALR", nAlerts]] as const) {
    await s.counters.updateOne({ _id: `${prefix}-${year}` }, { $set: { n } }, { upsert: true });
  }
}
// ---------------------------------------------------------------- Mare: sensors LoRa i alertes de demostració
const DEMO_SENSORS: [id: string, devEui: string, name: string, zoneId: string, metrics: MetricId[]][] = [
  ["lora-moll-costa", "70B3D57ED0060A01", "Anemòmetre del Moll de Costa", "moll-costa", ["wind", "gust", "windDir", "temp"]],
  ["lora-dic-llevant", "70B3D57ED0060A02", "Boia i anemòmetre del Dic de Llevant", "dic-llevant", ["wave", "wavePeriod", "wind", "gust", "windDir"]],
  ["lora-ponts-petxina", "70B3D57ED0060A03", "Pluviòmetre i nivell dels Ponts Petxina", "ponts-petxina", ["rain1h", "rainAcc", "seaLevel"]],
  ["lora-moll-andalusia", "70B3D57ED0060A04", "Anemòmetre de grues del Moll d'Andalusia", "moll-andalusia", ["wind", "gust", "windDir"]],
  ["lora-moll-castella", "70B3D57ED0060A05", "Anemòmetre de grues del Moll de Castella", "moll-castella", ["wind", "gust", "windDir"]],
  ["lora-moll-lleida", "70B3D57ED0060A06", "Estació del Moll de Lleida", "moll-lleida", ["wind", "gust", "temp", "rain1h"]],
];

/**
 * Lectures inventades però coherents amb el temporal de llevant obert i amb un aiguat antic, i les alertes que en surten
 * aplicant les mateixes regles que en producció (alert-rules.ts). Dates relatives a ara.
 */
async function seedMare(s: Store, incidents: Incident[], activeStart: Date, now: Date) {
  const H = 3600_000, STEP = 10 * 60_000;
  const zones = new Map(ZONES.map((z) => [z._id, z]));
  const bump = (h: number, peak: number, at: number, w: number, base: number) => base + (peak - base) * Math.exp(-((h - at) ** 2) / (2 * w * w));
  const wobble = (t: number, k: number) => Math.sin(t / 1.7e6 + k) * 0.04 + Math.sin(t / 5.3e5 + 2 * k) * 0.025;
  const sensors: Sensor[] = DEMO_SENSORS.map(([_id, devEui, name, zoneId, metrics]) => ({
    _id, devEui, name, zoneId, lat: zones.get(zoneId)!.lat + 0.0002, lon: zones.get(zoneId)!.lon - 0.0002, metrics, active: true,
    lastSeenAt: null, lastValues: {}, lastSignal: null, createdAt: new Date(Date.UTC(now.getFullYear(), 0, 1)), demo: true,
  }));
  // h = hores des de l'inici de l'episodi actiu
  const wind = (peak: number, at: number, w: number, k: number) => (t: number, h: number): Values => {
    const g = bump(h, peak, at, w, 34) * (1 + wobble(t, k));
    return { gust: Math.round(g), wind: Math.round(g * 0.63), windDir: Math.round(88 + 14 * Math.sin(t / 3.1e6 + k)) };
  };
  const profiles: Record<string, (t: number, h: number) => Values> = {
    "lora-moll-costa": (t, h) => ({ ...wind(104, 5, 2.4, 1)(t, h), temp: Math.round((13 - 1.5 * Math.sin(h / 4)) * 10) / 10 }),
    "lora-dic-llevant": (t, h) => ({ ...wind(99, 5.2, 2.6, 2)(t, h), wave: Math.round(bump(h, 5.3, 2.2, 2.2, 1.1) * (1 + wobble(t, 3)) * 10) / 10, wavePeriod: Math.round(bump(h, 9.5, 2.5, 3, 6) * 10) / 10 }),
    "lora-moll-andalusia": wind(101, 4.6, 2.2, 4),
    "lora-moll-castella": wind(94, 5.4, 2.3, 5),
    "lora-moll-lleida": (t, h) => ({ ...wind(79, 6.2, 1.8, 6)(t, h), temp: 13, rain1h: Math.max(0, Math.round(bump(h, 6, 8.4, 0.8, 0) * 10) / 10) }),
    "lora-ponts-petxina": (_t, h) => ({ rain1h: Math.max(0, Math.round(bump(h, 23, 8.6, 0.7, 0.2) * 10) / 10), seaLevel: Math.round(bump(h, 0.62, 3, 4, 0.18) * 100) / 100 }),
  };
  const readings: Reading[] = [];
  const add = (sensorId: string, from: number, to: number, origin: number, prof: (t: number, h: number) => Values) => {
    let acc = 0;
    for (let t = Math.ceil(from / STEP) * STEP; t <= to; t += STEP) {
      const values = prof(t, (t - origin) / H);
      if (values.rain1h != null) { acc += values.rain1h / 6; if (DEMO_SENSORS.find((x) => x[0] === sensorId)![4].includes("rainAcc")) values.rainAcc = Math.round(acc * 10) / 10; }
      readings.push({ _id: randomUUID(), sensorId, zoneId: sensors.find((x) => x._id === sensorId)!.zoneId, at: new Date(t), receivedAt: new Date(t + 4000), values, network: "demo", fcnt: null, rssi: -95, snr: 6, gateway: "gw-demo", demo: true });
    }
  };
  const t0 = +activeStart;
  for (const [id, prof] of Object.entries(profiles)) add(id, t0 - 2 * H, +now, t0, prof);
  // Aiguat de tardor: el sensor dels Ponts Petxina va detectar la tromba (alerta confirmada pel primer impacte)
  const flood = incidents.find((i) => i.zoneId === "ponts-petxina" && i.severity === 5);
  if (flood) add("lora-ponts-petxina", +flood.createdAt - 2 * H, +flood.createdAt + 3 * H, +flood.createdAt, (_t, h) => ({ rain1h: Math.max(0, Math.round(bump(h, 71, -0.3, 0.9, 1) * 10) / 10), seaLevel: Math.round(bump(h, 0.74, 0.5, 2, 0.2) * 100) / 100 }));
  // Ratxes de fa tres dies al Moll de Lleida sense cap conseqüència: alerta descartada
  add("lora-moll-lleida", +now - 74 * H, +now - 71 * H, +now - 72.5 * H, (t, h) => ({ ...wind(76, 0, 0.6, 7)(t, h), temp: 15, rain1h: 0 }));

  // Les mateixes regles que en producció, aplicades en ordre
  readings.sort((a, b) => +a.at - +b.at);
  const alerts: (AlertCore & { createdAt: Date; updatedAt: Date })[] = [];
  for (const r of readings) {
    for (const h of hits(r.values, DEFAULT_SETTINGS.thresholds)) {
      const prev = alerts.find((a) => a.zoneId === r.zoneId && a.phenomenon === h.phenomenon && +a.window.to >= +r.at);
      const next = applyHit(prev ?? null, h, r.sensorId, r.zoneId, r.at);
      if (prev) Object.assign(prev, next, { updatedAt: r.at }); else alerts.push({ ...next, createdAt: r.at, updatedAt: r.at });
    }
  }
  const docs: PredictiveAlert[] = alerts.map((a, k) => {
    const linked = incidents.filter((i) => i.status !== "descartada" && matchesImpact(a, i)).sort((x, y) => +x.createdAt - +y.createdAt);
    const status = linked.length ? "confirmada" : +a.window.to < +now ? "descartada" : "activa";
    const closedAt = status === "confirmada" ? linked[0].createdAt : status === "descartada" ? a.window.to : null;
    return {
      _id: `ALR-${now.getFullYear()}-${String(k + 1).padStart(4, "0")}`, ...a, status, impactIds: linked.map((i) => i._id), noticeId: null,
      reason: status === "confirmada" ? `Vinculada a ${linked[0]._id}` : status === "descartada" ? "La finestra s'ha acabat sense cap impacte" : "",
      closedAt, closedBy: status === "activa" ? null : status === "confirmada" ? "Embat (pare)" : "Embat (mare)", demo: true,
    };
  });
  for (const d of docs) for (const id of d.impactIds) {
    const inc = incidents.find((i) => i._id === id)!;
    await s.incidents.updateOne({ _id: id }, { $push: { timeline: { $each: [{ at: inc.createdAt, by: "Embat (pare)", kind: "sistema", text: `Ho havia previst l'alerta ${d._id} dels sensors (nivell ${d.level})` }], $sort: { at: 1 } } } });
  }
  // Nivell alt -> avís directe al SAC, com fa la mare en producció
  const notices: Notice[] = docs.filter((d) => d.level !== "groc" && +d.createdAt > t0 - 3 * H).map((d) => ({
    _id: randomUUID(), eventId: null, incidentId: null, title: `Alerta ${d.level} dels sensors: ${PHENOMENA[d.phenomenon].label.toLowerCase()} a ${zones.get(d.zoneId)!.name}`,
    body: `Pic de ${d.peak.value} ${d.peak.unit} al sensor ${d.peak.sensorId}. Alerta ${d._id}.`, urgent: d.level === "vermell", orgIds: ["sac"], by: "Embat (mare)", at: d.createdAt,
    acks: [{ orgId: "sac", by: "Coordinació SAC", at: new Date(+d.createdAt + 6 * 60_000) }], email: "no_configurat", demo: true,
  }));
  for (const n of notices) { const d = docs.find((x) => n.body.includes(x._id))!; d.noticeId = n._id; }
  for (const sn of sensors) {
    const last = readings.filter((r) => r.sensorId === sn._id).at(-1);
    if (last) Object.assign(sn, { lastSeenAt: last.at, lastValues: last.values, lastSignal: { rssi: last.rssi, snr: last.snr, gateway: last.gateway } });
  }
  await s.sensors.bulkWrite(sensors.map((x) => ({ replaceOne: { filter: { _id: x._id }, replacement: x, upsert: true } })));
  if (readings.length) await s.readings.insertMany(readings, { ordered: false });
  if (docs.length) await s.alerts.insertMany(docs);
  if (notices.length) await s.notices.insertMany(notices);
  return docs.length;
}
