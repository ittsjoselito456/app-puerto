/**
 * Prova de cap a peus contra un servidor en marxa amb DEMO_MODE=true.
 *   node tests/recorregut.mjs http://localhost:3000
 * Crea dades i, en acabar, reinicia la demostració. No la feu servir amb dades reals.
 */
import assert from "node:assert/strict";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let n = 0;
const ok = (what) => { n++; console.log(`  ok  ${what}`); };

async function call(path, { method, body, form, cookie, key, headers } = {}) {
  const r = await fetch(BASE + path, {
    method: method ?? (body !== undefined || form ? "POST" : "GET"), redirect: "manual",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, headers: r.headers, data: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
async function good(path, o) { const r = await call(path, o); assert.ok(r.status < 300, `${path} -> ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; }
async function bad(path, status, o) { const r = await call(path, o); assert.equal(r.status, status, `${path}: s'esperava ${status} i ha tornat ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; }
const patch = (body, cookie) => ({ method: "PATCH", body, cookie });

const { demo, users } = await good("/api/auth/demo");
assert.ok(demo, "Cal DEMO_MODE=true");
const enter = async (role, name) => {
  const u = users.find((x) => x.role === role && (!name || x.name.includes(name)));
  const r = await call("/api/auth/demo", { body: { email: u.email } });
  const c = r.headers.get("set-cookie"); assert.match(c, /HttpOnly/i);
  return c.split(";")[0];
};
const [admin, coord, equip, extern, direccio] = [await enter("admin"), await enter("coordinacio"), await enter("operatiu", "manteniment"), await enter("extern"), await enter("direccio")];
await good("/api/demo/reset", { method: "POST", cookie: admin });

console.log("Accés");
for (const p of ["/api/bootstrap", "/api/incidents", "/api/overview", "/api/orders", "/api/stream", "/api/export/pde"]) await bad(p, 401);
assert.equal((await call("/incidencies")).status, 307); ok("sense sessió no es veu res");
await bad("/api/auth/login", 401, { body: { email: "ningu@example.org", password: "incorrecta" } }); ok("una contrasenya dolenta no entra");
await bad("/api/zones/moll-reus", 403, { ...patch({ status: "aturat" }, coord), headers: { origin: "https://una-altra-web.example" } }); ok("una altra web no pot fer accions");

console.log("Avís ciutadà");
const ctx = await good("/api/public/context");
const z = ctx.zones.find((x) => x._id === "moll-reus") ?? ctx.zones[0];
assert.ok(!("costHour" in z)); ok("la part pública no mostra dades internes");
const report = (extra = {}) => {
  const f = new FormData();
  f.set("data", JSON.stringify({ impact: "arbre", lat: z.lat, lon: z.lon, place: "Porta 2", description: "Arbre al mig del pas", danger: true, blocks: true, severity: 1, reporter: { kind: "treballador", name: "Prova", contact: "600000000", lang: "es" }, ...extra }));
  f.set("via", "qr"); f.append("photos", new Blob([PNG], { type: "image/png" }), "foto.png");
  return f;
};
const { token } = await good("/api/public/report", { form: report() });
assert.match(token, /^[2-9A-HJKMNP-Z]{8}$/); ok(`avís rebut (${token})`);
const fake = report(); fake.set("photos", new Blob(["<script>alert(1)</script>"], { type: "image/png" }), "foto.png");
await bad("/api/public/report", 415, { form: fake }); ok("un fitxer que no és una foto es rebutja");
await bad("/api/public/report", 422, { form: report({ lat: 10 }) }); ok("un punt fora de la zona es rebutja");
const bot = report(); bot.set("web", "http://spam.example");
assert.equal((await good("/api/public/report", { form: bot })).token, "REBUT"); ok("els robots no creen avisos");
const near = await good("/api/public/nearby", { body: { impact: "arbre", lat: z.lat + 0.0003, lon: z.lon } });
assert.equal(near.length, 1); assert.ok(!near[0].reporter && !near[0].token); ok("reconeix que ja n'hi ha un a prop");
assert.equal((await good(`/api/public/confirm/${near[0]._id}`, { method: "POST" })).token, token); ok("una altra persona ho confirma");
assert.equal((await good(`/api/public/track/${token}`)).confirmations, 1);
await bad("/api/public/track/AAAAAAAA", 404);

console.log("Gestió");
const id = near[0]._id;
let d = await good(`/api/incidents/${id}`, { cookie: coord });
assert.equal(d.incident.channel, "qr"); assert.equal(d.incident.severity, 5); assert.equal(d.incident.priority, "P1"); assert.equal(d.incident.reporter.contact, "600000000"); ok("la prioritat la calcula el sistema, no qui avisa");
d = await good(`/api/incidents/${id}`, { cookie: equip }); assert.equal(d.incident.reporter.contact, "Reservat"); assert.equal(d.incident.reporter.name, "Reservat"); ok("els equips no veuen les dades personals");
await bad(`/api/incidents/${id}`, 404, { cookie: extern }); ok("una entitat externa no veu el que no li pertoca");
const foto = d.incident.photos[0].id;
assert.ok(Buffer.isBuffer(await good(`/api/files/${foto}`, { cookie: coord }))); await bad(`/api/files/${foto}`, 404, { cookie: extern }); await bad(`/api/files/${foto}`, 401); ok("les fotos tenen els mateixos permisos");
const assign = { action: "assigna", orgId: "manteniment", severity: 4, danger: true, blocks: true, partners: ["ajuntament"], createOrder: true, note: "Aneu-hi ara" };
await bad(`/api/incidents/${id}`, 403, patch(assign, equip)); await bad(`/api/incidents/${id}`, 403, patch({ action: "nota", text: "hola" }, direccio));
await bad(`/api/incidents/${id}`, 409, patch({ action: "tanca" }, coord)); ok("cada perfil fa només el que li toca, i en ordre");
const both = await Promise.all([call(`/api/incidents/${id}`, patch(assign, coord)), call(`/api/incidents/${id}`, patch({ action: "descarta", reason: "prova simultània" }, admin))]);
assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
{ const x = await good(`/api/incidents/${id}`, { cookie: coord }); assert.equal(x.orders.filter((y) => y.status === "pendent").length, both[0].status === 200 ? 1 : 0); }
ok("dues persones alhora: només una guanya i l'altra ho sap");
if (both[1].status === 200) { await good(`/api/incidents/${id}`, patch({ action: "reobre", reason: "prova" }, coord)); await good(`/api/incidents/${id}`, patch(assign, coord)); }
d = await good(`/api/incidents/${id}`, { cookie: extern }); assert.equal(d.incident.status, "validada"); ok("l'Ajuntament la veu quan hi col·labora");
await bad(`/api/incidents/${id}`, 403, patch({ action: "inicia" }, extern)); await bad(`/api/incidents/${id}`, 403, patch({ action: "resol", resolution: "Arbre retirat", econType: "cap", cost: 0 }, extern));
await good(`/api/incidents/${id}`, patch({ action: "nota", text: "Hi enviem una patrulla" }, extern)); ok("qui col·labora hi posa notes, però no la pot donar per feta");
let o = (await good(`/api/incidents/${id}`, { cookie: coord })).orders.find((x) => x.status === "pendent"); assert.ok(o.steps.length >= 3);
await bad(`/api/orders/${o._id}`, 404, patch({ status: "feta" }, extern));
await good(`/api/orders/${o._id}`, patch({ step: { index: 0, done: true } }, equip));
d = await good(`/api/incidents/${id}`, { cookie: coord }); assert.equal(d.incident.status, "en_curs"); ok("marcar el primer pas posa la incidència en curs");
await good(`/api/orders/${o._id}`, patch({ hours: 2.5, cost: 180.5, rosmimanRef: "RM-1" }, equip));
await good(`/api/incidents/${id}`, patch({ action: "resol", resolution: "Arbre retirat", econType: "danys", cost: 320 }, equip));
d = await good(`/api/incidents/${id}`, { cookie: coord }); assert.equal(d.incident.status, "resolta"); assert.equal(d.orders.find((x) => x._id === o._id).status, "feta"); ok("en resoldre-la, l'ordre també queda feta");
await good(`/api/incidents/${id}`, patch({ action: "tanca" }, coord));
const tr = await good(`/api/public/track/${token}`); assert.equal(tr.status, "tancada"); assert.ok(!JSON.stringify(tr).includes("Aneu-hi ara")); ok("qui va avisar veu que està arreglat, però no les notes internes");
const second = (await good("/api/incidents", { cookie: coord, body: { channel: "telefon", report: { impact: "arbre", zoneId: z._id, description: "Trucada", reporter: { kind: "ciutadania", name: "", contact: "", lang: "ca" } } } }));
const third = (await good("/api/incidents", { cookie: coord, body: { channel: "correu", report: { impact: "arbre", zoneId: z._id } } }));
assert.ok(third.duplicates.includes(second._id)); await good(`/api/incidents/${third._id}`, patch({ action: "fusiona", into: second._id }, coord));
assert.equal((await good(`/api/incidents/${second._id}`, { cookie: coord })).incident.confirmations, 1); ok("trucada i correu del mateix fet queden en una sola incidència");

console.log("Zones i episodi");
await bad(`/api/zones/${z._id}`, 403, patch({ status: "aturat" }, extern)); await bad(`/api/zones/${z._id}`, 403, patch({ costHour: 5 }, coord));
const before = await good("/api/overview", { cookie: coord });
await good(`/api/zones/${z._id}`, patch({ status: "aturat", reason: "Prova" }, equip));
const after = await good("/api/overview", { cookie: coord }); assert.ok(after.operability < before.operability); ok(`aturar una zona baixa l'operativitat (${before.operability} -> ${after.operability} %)`);
const out = await good("/api/overview", { cookie: extern }); assert.equal(out.cost, null); assert.ok((await good("/api/bootstrap", { cookie: extern })).zones.every((x) => x.costHour === 0)); ok("les entitats externes no veuen els costos");
await bad("/api/analytics", 403, { cookie: extern }); await bad("/api/export/pde", 403, { cookie: extern }); await bad("/api/export/rosmiman", 403, { cookie: extern });
const ev = (await good("/api/bootstrap", { cookie: coord })).activeEvent;
let e = await good(`/api/events/${ev._id}`, { cookie: coord });
const todo = e.event.tasks.filter((t) => !t.done).slice(0, 4);
await Promise.all(todo.map((t) => good(`/api/events/${ev._id}`, patch({ task: { id: t.id, done: true } }, coord))));
e = await good(`/api/events/${ev._id}`, { cookie: coord }); assert.ok(todo.every((t) => e.event.tasks.find((x) => x.id === t.id).done)); ok("quatre tasques marcades alhora no es trepitgen");
await bad(`/api/events/${ev._id}`, 422, patch({ task: { id: "no-existeix", done: true } }, coord)); await bad(`/api/events/${ev._id}`, 403, patch({ level: "vermell" }, equip));
await good(`/api/events/${ev._id}`, patch({ phase: "recuperacio" }, coord));
await bad(`/api/events/${ev._id}`, 409, patch({ phase: "tancat" }, coord)); ok("no es pot tancar un episodi amb zones aturades");
for (const x of (await good("/api/bootstrap", { cookie: coord })).zones.filter((q) => q.status !== "operatiu")) await good(`/api/zones/${x._id}`, patch({ status: "operatiu" }, coord));
await good(`/api/events/${ev._id}`, patch({ phase: "tancat", lessons: "Prova" }, coord));
e = await good(`/api/events/${ev._id}`, { cookie: coord }); assert.ok(e.event.end && e.stats.curve.at(-1).v === 100 && e.stats.total > 0); ok("episodi tancat, amb corba de recuperació i cost");
const ne = await good("/api/events", { cookie: coord, body: { phenomenon: "pluja", level: "taronja", phase: "vigilancia", notify: ["ajuntament", "manteniment", "sac"], params: { intensitat: "40" } } });
assert.ok(ne.tasks.length > 10);
const av = (await good("/api/notices", { cookie: extern }))[0]; assert.equal(av.eventId, ne._id); assert.ok(av.acks.some((a) => a.orgId === "sac"));
await good(`/api/notices/${av._id}/ack`, { method: "POST", cookie: extern }); await good(`/api/notices/${av._id}/ack`, { method: "POST", cookie: extern });
assert.equal((await good("/api/notices", { cookie: coord }))[0].acks.filter((a) => a.orgId === "ajuntament").length, 1); ok("nou episodi: avisa els equips i consta qui ho ha confirmat");

console.log("Agents d'IA");
await bad("/api/v1/informes", 401, { body: { description: "sense clau" } });
await bad("/api/keys", 403, { cookie: coord, body: { name: "prova" } });
const k = await good("/api/keys", { cookie: admin, body: { name: "Agent de prova" } });
const cat = await good("/api/v1/cataleg", { key: k.key }); assert.ok(cat.impactes.length && cat.fenomens.length && cat.zones.length);
const spec = await good("/api/v1/openapi.json"); assert.ok(spec.paths["/api/v1/informes"] ?? spec.paths["/informes"]); ok("catàleg i especificació OpenAPI");
await good("/api/settings", patch({ aiAutoAccept: false }, admin)); // en aquesta part decideix sempre una persona
const old = new Date(Date.now() - 30 * 3600_000).toISOString();
const inf = { externalId: "x-1", confidence: 0.95, description: "Tanca caiguda", impact: "mobiliari", zoneId: z._id, severity: 2, occurredAt: old, rawText: "text original" };
const r1 = await call("/api/v1/informes", { key: k.key, body: inf }); assert.equal(r1.status, 201); assert.equal(r1.data.status, "pendent");
const r2 = await call("/api/v1/informes", { key: k.key, body: inf }); assert.equal(r2.status, 200); assert.equal(r2.data.id, r1.data.id); ok("un informe repetit no es duplica");
await bad("/api/v1/informes", 422, { key: k.key, body: { ...inf, externalId: "x-2", zoneId: "inventada" } }); await bad("/api/v1/informes", 422, { key: k.key, body: { ...inf, externalId: "x-3", impact: "ovni" } }); ok("les dades que no són al catàleg es rebutgen amb una explicació");
const ph = new FormData(); ph.append("fotos", new Blob([PNG]), "a.png"); await good(`/api/v1/informes/${r1.data.id}/fotos`, { key: k.key, form: ph });
await bad("/api/inbox", 403, { cookie: equip });
const acc = await good(`/api/inbox/${r1.data.id}`, { cookie: coord, body: { action: "accepta", edit: { severity: 3 } } });
d = await good(`/api/incidents/${acc.incidentId}`, { cookie: coord }); assert.equal(d.incident.severity, 3); assert.equal(d.incident.channel, "agent_ia"); assert.equal(d.incident.photos.length, 1); assert.equal(d.incident.createdAt, old); assert.ok(new Date(d.incident.dueAck) > new Date()); ok("una persona el comprova i es converteix en incidència");
await bad(`/api/inbox/${r1.data.id}`, 409, { cookie: coord, body: { action: "rebutja" } });
const doc = new FormData(); doc.append("file", new Blob(["Informe de prova"]), "informe.txt");
const dd = await good("/api/documents", { cookie: equip, form: doc });
assert.ok((await good("/api/v1/documents", { key: k.key })).some((x) => x._id === dd._id));
assert.equal((await good(`/api/v1/documents/${dd._id}/fitxer`, { key: k.key })).toString(), "Informe de prova");
const k2 = await good("/api/keys", { cookie: admin, body: { name: "Segon agent" } });
const claim = await Promise.all([k, k2].map((x) => call(`/api/v1/documents/${dd._id}`, { method: "PATCH", key: x.key, body: { status: "en_proces" } })));
assert.deepEqual(claim.map((x) => x.status).sort(), [200, 409]); ok("dos agents no processen el mateix document");
await good("/api/settings", patch({ aiAutoAccept: true }, admin));
const auto = await good("/api/v1/informes", { key: k.key, body: { ...inf, externalId: "x-9", impact: "fauna" } }); assert.equal(auto.status, "acceptada"); assert.ok(auto.incidentId); ok("acceptació automàtica quan l'equip l'activa");
await good("/api/settings", patch({ aiAutoAccept: true }, admin)); // valor per defecte: el pare decideix els casos clars
await good(`/api/keys/${k.key ? k._id : ""}`, { method: "DELETE", cookie: admin }); await bad("/api/v1/cataleg", 401, { key: k.key }); await good(`/api/keys/${k2._id}`, { method: "DELETE", cookie: admin }); ok("una clau revocada deixa de funcionar");

console.log("Exportacions i configuració");
const x1 = await call("/api/export/pde?year=" + new Date().getFullYear(), { cookie: direccio }); assert.equal(x1.data.subarray(0, 2).toString(), "PK"); assert.match(x1.headers.get("content-type"), /spreadsheetml/); ok(`Excel de Puertos del Estado (${x1.data.length} bytes)`);
const x2 = (await call("/api/export/rosmiman?all=1", { cookie: coord })).data.toString("utf8"); assert.ok(x2.split("\n").length > 10 && x2.includes("Arbre")); ok("CSV per a ROSMIMAN");
const an = await good("/api/analytics?year=" + new Date().getFullYear(), { cookie: direccio }); assert.ok(an.total > 20 && an.repeats.length && an.cost > 0); ok("anàlisi");
await bad("/api/settings", 422, patch({ thresholds: { vent: [90, 80, 70], onatge: [1, 2, 3], pluja: [1, 2, 3], temperatura: [1, 2, 3] } }, admin)); await bad("/api/settings", 403, patch({ limitedFactor: 0.5 }, coord));
const email = `prova-${Date.now()}@example.org`;
const u = await good("/api/users", { cookie: admin, body: { name: "Prova", email, orgId: "manteniment", role: "operatiu", password: "contrasenya-llarga" } });
const li = await call("/api/auth/login", { body: { email, password: "contrasenya-llarga" } }); assert.equal(li.status, 200); const nc = li.headers.get("set-cookie").split(";")[0]; await good("/api/bootstrap", { cookie: nc });
await good(`/api/users/${u._id}`, patch({ active: false }, admin)); await bad("/api/bootstrap", 401, { cookie: nc }); ok("donar i retirar l'accés a una persona");
const ad = await good("/api/admin", { cookie: admin }); assert.ok(!JSON.stringify(ad).match(/passwordHash|"hash"/)); await bad("/api/admin", 403, { cookie: coord }); ok("les contrasenyes i les claus no surten mai de la base de dades");
const { weather: w } = await good("/api/weather", { cookie: coord }); assert.ok(w.hours.length >= 24); ok(`previsió (${w.source})`);

await good("/api/demo/reset", { method: "POST", cookie: admin });
console.log(`\n${n} comprovacions correctes. Demostració reiniciada.`);
