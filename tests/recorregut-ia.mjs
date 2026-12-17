/**
 * Prova de cap a peus del mòdul d'IA (esquema docs/esquema-modul-ia.png) contra un servidor amb DEMO_MODE=true:
 * barrera amb reintents, decisions del pare (fusió, SAC, impacte nou, episodi, clima), mare LoRa i alertes,
 * RGPD, historial de canvis i ROSMIMAN.
 *   node tests/recorregut-ia.mjs http://localhost:3000
 * Reinicia les dades d'exemple al principi i al final. No la feu servir amb dades reals.
 */
import assert from "node:assert/strict";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let n = 0;
const ok = (what) => { n++; console.log(`  ok  ${what}`); };
async function call(path, { method, body, form, cookie, key } = {}) {
  const r = await fetch(BASE + path, {
    method: method ?? (body !== undefined || form ? "POST" : "GET"), redirect: "manual",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, data: type.includes("json") ? await r.json() : await r.text() };
}
async function good(path, o) { const r = await call(path, o); assert.ok(r.status < 300, `${path} -> ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; }
async function expect(path, status, o) { const r = await call(path, o); assert.equal(r.status, status, `${path}: s'esperava ${status} i ha tornat ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; }
const patch = (body, cookie) => ({ method: "PATCH", body, cookie });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, f, tries = 20) { for (let i = 0; i < tries; i++) { const v = await f(); if (v) return v; await wait(300); } assert.fail(`No ha passat: ${what}`); }

const { demo, users } = await good("/api/auth/demo");
assert.ok(demo, "Cal DEMO_MODE=true");
const enter = async (role) => {
  const r = await fetch(BASE + "/api/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: users.find((x) => x.role === role).email }) });
  return r.headers.get("set-cookie").split(";")[0];
};
const [admin, coord, equip, extern] = [await enter("admin"), await enter("coordinacio"), await enter("operatiu"), await enter("extern")];
await good("/api/demo/reset", { method: "POST", cookie: admin });
await good("/api/settings", patch({ aiAutoAccept: true, alertDirectLevel: "taronja" }, admin));
const { key } = await good("/api/keys", { cookie: admin, body: { name: "Fill de prova" } });
const ev = (await good("/api/bootstrap", { cookie: coord })).activeEvent;

console.log("Mare i alertes de demostració");
let al = await good("/api/alerts", { cookie: coord });
assert.ok(al.sensors.length >= 5 && al.sensors.every((s) => s.lastSeenAt)); ok(`${al.sensors.length} sensors LoRa amb lectures`);
assert.ok(al.alerts.some((a) => a.status === "confirmada" && a.impactIds.length) && al.alerts.some((a) => a.status === "descartada")); ok("hi ha alertes confirmades per impactes i descartades");
const lleida = al.alerts.find((a) => a.zoneId === "moll-lleida" && a.status === "activa");
assert.ok(lleida, "alerta activa al Moll de Lleida"); ok(`alerta activa sense impactes (${lleida._id})`);
await expect("/api/alerts", 403, { cookie: extern }); ok("les entitats externes no veuen les alertes");

console.log("Barrera de protecció");
const dolent = { externalId: "barrera-1", description: "Tanques caigudes al vial", impact: "tanques", zoneId: "moll-lleida", confidence: 0.7, rawText: "Han caigut unes tanques al vial del Moll de Lleida" };
let r = await expect("/api/v1/informes", 422, { key, body: dolent }); assert.equal(r.attempt, 1); assert.equal(r.retriesLeft, 2); assert.equal(r.issues[0].path, "impact");
r = await expect("/api/v1/informes", 422, { key, body: { ...dolent, zoneId: "el-far", impact: "mobiliari" } }); assert.equal(r.retriesLeft, 1); assert.equal(r.issues[0].path, "zoneId"); ok("un informe no vàlid torna al fill amb els errors (2 vegades)");
r = await expect("/api/v1/informes", 202, { key, body: { ...dolent, severity: 9 } }); assert.equal(r.sac, true); assert.equal(r.status, "pendent"); assert.equal(r.validation.ok, false);
const inbox = await good("/api/inbox", { cookie: coord }); const sac = inbox.items.find((x) => x._id === r.id);
assert.equal(sac.payload.zoneId, "moll-lleida"); assert.equal(sac.payload.severity, null); ok("al tercer error passa al SAC amb el que sí que és vàlid");
await expect("/api/v1/informes", 200, { key, body: dolent }); ok("un cop al SAC, repetir-lo no el duplica");
const okAt2 = { externalId: "barrera-2", description: "Panell solt", impact: "ovni", zoneId: "moll-lleida", confidence: 0.4 };
await expect("/api/v1/informes", 422, { key, body: okAt2 });
r = await expect("/api/v1/informes", 201, { key, body: { ...okAt2, impact: "mobiliari" } }); assert.equal(r.validation.attempts, 2); assert.equal(r.decision, "revisar"); ok("si es corregeix, passa; amb poca confiança, decideix el SAC");

console.log("Pare: fusionar, revisar o impacte nou");
const text = "Contenidor de residus bolcat pel vent al vial de servei del Moll de Lleida";
const base = { agent: "Fill de correu", channel: "correu", confidence: 0.95, impact: "mobiliari", zoneId: "moll-lleida", place: "Vial de servei", sources: ["correu:abc@exemple.cat"], receivedAt: new Date(Date.now() - 5 * 60_000).toISOString() };
const a1 = await expect("/api/v1/informes", 201, { key, body: { ...base, externalId: "p-1", description: text } });
assert.equal(a1.status, "acceptada"); assert.equal(a1.decision, "nou"); const A = a1.incidentId; ok(`cas clar: el pare crea l'impacte sol (${A})`);
let d = await good(`/api/incidents/${A}`, { cookie: coord });
assert.equal(d.incident.channel, "correu"); assert.deepEqual(d.incident.ai.sources, ["correu:abc@exemple.cat"]); assert.ok(+new Date(d.incident.registeredAt) < Date.now() - 4 * 60_000); ok("camps de control: canal, fonts i hora de recepció");
assert.equal(d.incident.eventId, ev._id); assert.equal(d.incident.phenomenon, "vent"); ok("pas 3: agrupat a l'episodi obert i n'hereta el fenomen");
d = await until("pas 1: clima completat", async () => { const x = await good(`/api/incidents/${A}`, { cookie: coord }); return x.incident.climate ? x : null; });
assert.ok(d.incident.climate.values.some((v) => v.source === "LoRa" && v.sourceId && v.at)); ok(`pas 1: clima amb valor, font i hora (${d.incident.climate.values.map((v) => `${v.label} ${v.value}`).join(", ")})`);
al = await good("/api/alerts", { cookie: coord });
assert.ok(al.alerts.find((a) => a._id === lleida._id).impactIds.includes(A)); assert.equal(al.alerts.find((a) => a._id === lleida._id).status, "confirmada"); ok("l'alerta que ho preveia queda confirmada");

const a2 = await expect("/api/v1/informes", 201, { key, body: { ...base, externalId: "p-2", description: `RV: ${text}` } });
d = await good(`/api/incidents/${a2.incidentId}`, { cookie: coord });
assert.equal(d.incident.mergedInto, A); assert.equal((await good(`/api/incidents/${A}`, { cookie: coord })).incident.confirmations, 1); ok("similitud > 0,9: fusió automàtica, sense perdre l'avís");
const a3 = await expect("/api/v1/informes", 201, { key, body: { ...base, externalId: "p-3", place: "", description: "Contenidor de residus bolcat al vial de servei del Moll de Lleida, no es pot passar" } });
assert.equal(a3.status, "pendent"); assert.equal(a3.decision, "revisar"); assert.ok(a3.similar[0].sim >= 0.7 && a3.similar[0].sim <= 0.9); ok(`similitud ${a3.similar[0].sim}: decideix el SAC`);
const m = await good(`/api/inbox/${a3.id}`, { cookie: coord, body: { action: "accepta", mergeInto: A } });
assert.equal((await good(`/api/incidents/${m.incidentId}`, { cookie: coord })).incident.mergedInto, A); ok("el SAC el fusiona des de la safata");
const a4 = await expect("/api/v1/informes", 201, { key, body: { ...base, externalId: "p-4", place: "", description: "Banc de fusta arrencat davant de l'estació marítima" } });
assert.equal(a4.decision, "nou"); assert.ok(a4.incidentId && a4.incidentId !== A); ok("similitud < 0,7: impacte nou");

console.log("Pare en els avisos del tauler");
const t1 = await good("/api/incidents", { cookie: coord, body: { channel: "telefon", report: { impact: "via", zoneId: "moll-galicia", description: "" } } });
const t2 = await good("/api/incidents", { cookie: coord, body: { channel: "correu", report: { impact: "via", zoneId: "moll-galicia" } } });
assert.deepEqual(t2.pare.review.duplicates.map((x) => x.id), [t1._id]); ok("sense text per comparar, el pare no fusiona: ho marca per al SAC");
await good(`/api/incidents/${t2._id}`, patch({ action: "no_duplicat" }, coord));
assert.equal((await good(`/api/incidents/${t2._id}`, { cookie: coord })).incident.review, null); ok("el SAC decideix i la marca desapareix");
const t3 = await good("/api/incidents", { cookie: coord, body: { channel: "intern", report: { impact: "inundacio", zoneId: "moll-galicia", phenomenon: "pluja", description: "Bassal al vial" } } });
assert.equal(t3.pare.eventId, null); assert.ok(t3.pare.review.event.reason.includes("vent")); ok("fenomen diferent del de l'episodi: episodi per revisar");
await good(`/api/incidents/${t3._id}`, patch({ action: "confirma_episodi", eventId: ev._id }, coord));
d = await good(`/api/incidents/${t3._id}`, { cookie: coord }); assert.equal(d.incident.eventId, ev._id); assert.equal(d.incident.review, null); ok("el SAC confirma l'episodi");

console.log("Sensors LoRa");
await expect("/api/sensors", 403, { cookie: coord, body: { id: "x", name: "x", zoneId: "moll-lleida", metrics: ["gust"] } });
await good("/api/sensors", { cookie: admin, body: { id: "prova-galicia", devEui: "70b3d57ed00fffff", name: "Sensor de prova", zoneId: "moll-galicia", metrics: ["gust", "wind"] } });
const ttn = (gust, at = new Date()) => ({ end_device_ids: { device_id: "prova-galicia", dev_eui: "70B3D57ED00FFFFF" }, received_at: at.toISOString(), uplink_message: { f_cnt: 1, decoded_payload: { wind_gust: gust, wind_speed: 40, bateria: 3.5 }, rx_metadata: [{ gateway_ids: { gateway_id: "gw" }, rssi: -99, snr: 5 }] } });
r = await good("/api/v1/lectures", { key, body: ttn(60) }); assert.equal(r.accepted, 1); assert.equal(r.alerts.length, 0); assert.ok(r.ignored.some((x) => x.includes("bateria"))); ok("lectura sota els llindars: cap alerta");
const at = new Date(Date.now() - 1000);
r = await good("/api/v1/lectures", { key, body: ttn(95, at) }); assert.equal(r.alerts.length, 1);
await expect("/api/v1/lectures", 202, { key, body: ttn(95, at) }).then((x) => assert.equal(x.duplicates, 1)); ok("ratxa de 95 km/h: alerta taronja; una lectura repetida no es compta dues vegades");
const alr = (await good("/api/v1/alertes?estat=activa", { key })).find((a) => a._id === r.alerts[0]) ?? (await good("/api/v1/alertes", { key })).find((a) => a._id === r.alerts[0]);
assert.equal(alr.level, "taronja"); assert.equal(alr.zoneId, "moll-galicia"); assert.ok(alr.predictedImpacts.includes("arbre")); assert.ok(new Date(alr.window.to) > new Date()); ok("esquema propi: tipus previst, zona, nivell, finestra i origen");
const notice = (await good("/api/notices", { cookie: coord })).find((x) => x.body.includes(alr._id));
assert.ok(notice && notice.orgIds.includes("sac")); ok("nivell alt: avís directe al SAC");
await expect("/api/v1/lectures", 422, { key, body: { sensorId: "no-existeix", values: { gust: 100 } } }); ok("un sensor no donat d'alta es rebutja (traçabilitat)");
await expect("/api/v1/lectures", 422, { key, body: { sensorId: "prova-galicia", values: { gust: 999 } } }); ok("una mesura fora de rang es rebutja");
const tv = await good("/api/incidents", { cookie: coord, body: { channel: "telefon", report: { impact: "via", zoneId: "moll-galicia", description: "Contenidor caigut al vial" } } });
assert.ok(tv.pare.alerts.includes(alr._id)); ok("cada impacte nou de la zona dins de la finestra s'hi vincula");
await good(`/api/alerts/${lleida._id}`, { cookie: coord, body: { action: "confirma", incidentId: a4.incidentId } }); ok("el SAC també pot vincular una alerta a mà");

console.log("RGPD i historial");
const f = new FormData();
const zl = (await good("/api/public/context")).zones.find((x) => x._id === "port-esportiu");
f.set("data", JSON.stringify({ impact: "fauna", lat: zl.lat, lon: zl.lon, description: "Gavina ferida", reporter: { kind: "ciutadania", name: "Maria Prova", contact: "600111222", lang: "ca" } }));
const { token } = await good("/api/public/report", { form: f });
const list = await good("/api/incidents?status=obertes", { cookie: coord });
const mine = list.find((x) => x.token === token);
assert.ok(mine && !JSON.stringify(list).includes("600111222")); ok("les llistes no porten mai dades personals");
d = await good(`/api/incidents/${mine._id}`, { cookie: coord }); assert.equal(d.incident.reporter.contact, "600111222");
d = await good(`/api/incidents/${mine._id}`, { cookie: equip }); assert.equal(d.incident.reporter.contact, "Reservat"); ok("el contacte és a part i només el veu qui hi té permís");
await good(`/api/incidents/${A}`, patch({ action: "assigna", orgId: "manteniment", severity: 2, danger: false, blocks: true, partners: [], createOrder: true, note: "" }, coord));
d = await good(`/api/incidents/${A}`, { cookie: coord });
assert.ok(d.changes.some((c) => c.field === "orgId" && c.to === "manteniment" && c.from === "")); assert.ok(d.changes.some((c) => c.field === "status" && c.from === "nova")); ok("historial de canvis amb el valor d'abans");

console.log("ROSMIMAN");
const ot = d.orders[0]; assert.equal(d.incident.workOrderId, ot._id);
await expect(`/api/incidents/${A}/orders`, 409, { cookie: coord, body: { title: "Una altra", orgId: "jardineria" } }); ok("1 impacte = 1 ordre de treball");
r = await good("/api/v1/rosmiman", { key, body: { ordres: [{ ot: ot._id, ref: "RM-90001", estat: "Cerrada", hores: 2, cost: 150 }, { ot: "OT-0000-0000", estat: "Cerrada" }] } });
assert.equal(r.updated, 1); assert.deepEqual(r.resolved, [A]); assert.equal(r.errors.length, 1);
d = await good(`/api/incidents/${A}`, { cookie: coord }); assert.equal(d.incident.status, "resolta"); assert.equal(d.orders[0].status, "feta"); assert.equal(d.orders[0].rosmiman.ref, "RM-90001"); ok("OT tancada a ROSMIMAN -> impacte resolt");
const csv = new FormData(); csv.append("file", new Blob(["\uFEFF\"OT_EMBAT\";\"REF_ROSMIMAN\";\"ESTADO\";\"HORAS\"\r\n\"\";\"RM-48211\";\"Cerrada\";\"3,5\"\r\n"], { type: "text/csv" }), "rosmiman.csv");
r = await good("/api/import/rosmiman", { cookie: coord, form: csv }); assert.equal(r.updated, 1); assert.equal(r.resolved.length, 1); ok("el mateix des del CSV de ROSMIMAN");
await good(`/api/incidents/${A}`, patch({ action: "tanca" }, coord)); ok("el SAC ho comprova i la tanca");

console.log("Exportació i anàlisi");
const an = await good(`/api/analytics?year=${new Date().getFullYear()}`, { cookie: coord });
assert.ok(an.ia.alerts.total > 0 && an.ia.pareAuto > 0 && an.ia.autoMerges > 0); ok(`anàlisi: encert de la mare ${an.ia.alerts.pct} %, ${an.ia.pareAuto} informes decidits pel pare`);
const spec = await good("/api/v1/openapi.json"); assert.ok(spec.paths["/lectures"] && spec.paths["/rosmiman"] && spec.components.schemas.Informe.properties.channel); ok("OpenAPI amb les rutes noves");

// Trucades: cal que el servidor i la prova tinguin el mateix TWILIO_AUTH_TOKEN i que BASE sigui PUBLIC_URL
const twilioToken = process.env.TWILIO_AUTH_TOKEN;
if (twilioToken) {
  console.log("Trucades en directe (Twilio)");
  const { createHmac } = await import("node:crypto");
  const tw = async (path, p, sig) => {
    const url = BASE + path;
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig ?? createHmac("sha1", twilioToken).update(url + Object.keys(p).sort().map((k) => k + p[k]).join("")).digest("base64") }, body: new URLSearchParams(p) });
    return { status: r.status, text: await r.text() };
  };
  const sid = `CA${Date.now()}`;
  let x = await tw("/api/telefon/entrada", { CallSid: sid, From: "+34600111333", To: "+34977000000" });
  assert.equal(x.status, 200); assert.match(x.text, /track="inbound_track"/); assert.match(x.text, /Moll de Costa/); ok("TwiML amb avís, transcripció de qui truca i zones com a pistes");
  assert.equal((await tw("/api/telefon/entrada", { CallSid: "CAfals" }, "firma-falsa")).status, 403); ok("sense la firma de Twilio no s'accepta res");
  let q = 1;
  for (const f of ["Hola, truco perquè ha caigut un arbre al Moll de Costa,", "davant del tinglado dos, i talla el pas."]) {
    await tw("/api/telefon/transcripcio", { CallSid: sid, SequenceId: String(q++), TranscriptionEvent: "transcription-content", Track: "inbound_track", Final: "true", TranscriptionData: JSON.stringify({ transcript: f, confidence: 0.9 }) });
  }
  let call = (await good("/api/calls", { cookie: coord })).calls.find((c) => c._id === sid);
  assert.equal(call.status, "en_curs"); assert.equal(call.segments.length, 2); assert.deepEqual([call.suggestion.impact, call.suggestion.zoneId, call.suggestion.blocks], ["arbre", "moll-costa", true]); ok("el text i el formulari s'omplen mentre parla");
  await tw("/api/telefon/transcripcio", { CallSid: sid, SequenceId: String(q++), TranscriptionEvent: "transcription-stopped" });
  call = await until("trucada tancada amb informe", async () => { const c = (await good("/api/calls", { cookie: coord })).calls.find((y) => y._id === sid); return c.status === "acabada" && c.inboxId ? c : null; });
  const item = (await good("/api/inbox", { cookie: coord })).items.find((i) => i._id === call.inboxId);
  assert.equal(item.channel, "telefon"); assert.ok(item.rawText.includes("tinglado")); ok(`en penjar, l'informe passa per la barrera i el pare (${item.proposal.action})`);
} else console.log("\n(Trucades: per provar-les, executeu la prova amb el mateix TWILIO_AUTH_TOKEN que el servidor)");

await good("/api/demo/reset", { method: "POST", cookie: admin });
console.log(`\n${n} comprovacions del mòdul d'IA correctes. Demostració reiniciada.`);
