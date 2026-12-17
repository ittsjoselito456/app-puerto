/** Proves del mòdul d'IA: barrera, pare (fusió i episodis), mare (LoRa) i alertes predictives. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { accuracy, applyHit, hits, isHigh, matchesImpact } from "../src/lib/alert-rules.ts";
import { numberFrom, orderStatusFrom, parseCsv } from "../src/lib/csv.ts";
import { DEFAULT_SETTINGS } from "../src/lib/domain.ts";
import { cardinal, parseUplinks, readValues } from "../src/lib/lora.ts";
import { MAX_RETRIES, SIM_AUTO, SIM_REVIEW, inboxProposal, mergeDecision, pickEvent, type EventLite } from "../src/lib/pare-rules.ts";
import { ingestSchema, salvage } from "../src/lib/schemas.ts";
import { comparableText, textSimilarity } from "../src/lib/similarity.ts";

const H = 3600_000;
const T0 = new Date(Date.UTC(2026, 11, 17, 8));
const at = (h: number) => new Date(+T0 + h * H);

test("els llindars són els de l'esquema", () => {
  assert.equal(SIM_AUTO, 0.9); assert.equal(SIM_REVIEW, 0.7); assert.equal(MAX_RETRIES, 2);
});

test("similitud: reenviaments iguals, paràfrasis al mig, coses diferents a baix", () => {
  const a = "Arbre caigut davant del Tinglado 3, talla el pas";
  assert.equal(textSimilarity(a, `RV: ${a.toUpperCase()}.`), 1);
  assert.ok(textSimilarity(a, "Arbre caigut davant el Tinglado 3 que talla el pas de vianants")! > SIM_AUTO);
  const para = textSimilarity("Pi caigut davant del Tinglado 3, talla el pas de vianants", "Ha caigut un pi davant del Tinglado 3 i no es pot passar")!;
  assert.ok(para >= SIM_REVIEW && para <= SIM_AUTO, `paràfrasi: ${para}`);
  assert.ok(textSimilarity(a, "Fanal inclinat al costat de la llotja")! < 0.3);
  assert.equal(textSimilarity("", a), null);
  assert.equal(textSimilarity("de la el", a), null); // només paraules buides
});
test("el títol automàtic no compta per a la similitud", () => {
  assert.equal(comparableText({ title: "Arbre o branca caiguda · Moll de Costa", description: "" }, "Arbre o branca caiguda · Moll de Costa"), "");
  assert.equal(comparableText({ title: "Pi caigut", description: "Al passeig", place: "Tinglado 3" }), "Pi caigut. Al passeig. Tinglado 3");
});

test("pas 2: >0,9 fusiona, 0,7-0,9 el SAC, <0,7 nou", () => {
  assert.deepEqual(mergeDecision([{ id: "A", sim: 0.95 }, { id: "B", sim: 0.8 }]), { verdict: "fusiona", into: "A", review: [] });
  assert.deepEqual(mergeDecision([{ id: "A", sim: 0.9 }]).verdict, "revisar"); // just 0,9 no és «més de 0,9»
  assert.deepEqual(mergeDecision([{ id: "A", sim: 0.75 }, { id: "B", sim: 0.2 }]).review.map((c) => c.id), ["A"]);
  assert.equal(mergeDecision([{ id: "A", sim: 0.69 }]).verdict, "nou");
  assert.equal(mergeDecision([]).verdict, "nou");
  assert.equal(mergeDecision([{ id: "A", sim: null }]).verdict, "revisar"); // sense text, no es pot decidir sol
});

test("pas 3: mateix fenomen dins de 12 h", () => {
  const ev: EventLite[] = [{ _id: "EP-1", phenomenon: "vent", start: at(0), end: null }];
  assert.equal(pickEvent(ev, at(5), "vent", at(6)).eventId, "EP-1");
  assert.equal(pickEvent(ev, at(-11), "vent", at(6)).eventId, "EP-1"); // 11 h abans de començar
  assert.equal(pickEvent(ev, at(-13), "vent", at(6)).eventId, null);
  const closed: EventLite[] = [{ _id: "EP-2", phenomenon: "pluja", start: at(-40), end: at(-20) }];
  assert.equal(pickEvent(closed, at(-9), "pluja", at(0)).eventId, "EP-2");
  assert.equal(pickEvent(closed, at(-7), "pluja", at(0)).eventId, null);
});
test("pas 3: si és ambigu, ho marca per revisar", () => {
  const two: EventLite[] = [{ _id: "EP-1", phenomenon: "vent", start: at(0), end: null }, { _id: "EP-2", phenomenon: "pluja", start: at(1), end: null }];
  const other = pickEvent([two[0]], at(2), "pluja", at(3));
  assert.equal(other.eventId, null); assert.ok(other.review?.reason.includes("vent"));
  const unknown = pickEvent(two, at(2), null, at(3));
  assert.ok(unknown.review && unknown.review.candidates.length === 2);
  const single = pickEvent([two[0]], at(2), null, at(3));
  assert.deepEqual([single.eventId, single.phenomenon, single.review], ["EP-1", "vent", null]); // hereta el fenomen
  const twins: EventLite[] = [{ _id: "EP-3", phenomenon: "vent", start: at(0), end: at(4) }, { _id: "EP-4", phenomenon: "vent", start: at(10), end: null }];
  const t = pickEvent(twins, at(9), "vent", at(11));
  assert.equal(t.eventId, "EP-4"); assert.ok(t.review);
});

test("el SAC només intervé en els casos dubtosos", () => {
  const base = { valid: true, impact: true, zone: true, confidence: 0.95, minConfidence: 0.9, merge: mergeDecision([]) };
  assert.deepEqual(inboxProposal(base), { action: "nou", into: null, reasons: [] });
  assert.equal(inboxProposal({ ...base, merge: mergeDecision([{ id: "INC-1", sim: 0.97 }]) }).action, "fusiona");
  for (const doubt of [{ valid: false }, { zone: false }, { impact: false }, { confidence: 0.5 }, { merge: mergeDecision([{ id: "INC-1", sim: 0.8 }]) }]) {
    const p = inboxProposal({ ...base, ...doubt });
    assert.equal(p.action, "revisar"); assert.equal(p.reasons.length, 1);
  }
});

test("barrera: el que no és vàlid no passa i el rescat no s'inventa res", () => {
  assert.equal(ingestSchema.safeParse({ description: "ok" }).success, false);
  assert.equal(ingestSchema.safeParse({ description: "Arbre caigut", impact: "ovni" }).success, false);
  const ok = ingestSchema.parse({ description: "Arbre caigut", channel: "telefon", sources: ["trucada:123"], receivedAt: "2026-12-17T09:30:00+01:00" });
  assert.equal(ok.channel, "telefon"); assert.deepEqual(ok.sources, ["trucada:123"]);
  const { data, dropped } = salvage({ description: "x", impact: "ovni", zoneId: "moll-costa", severity: 9, rawText: "Hi ha un arbre al mig del pas", confidence: 0.4 });
  assert.deepEqual(dropped.sort(), ["description", "impact", "severity"]);
  assert.equal(data.impact, undefined); assert.equal(data.severity, undefined); assert.equal(data.zoneId, "moll-costa");
  assert.equal(data.description, "Hi ha un arbre al mig del pas"); assert.equal(data.confidence, 0.4);
  assert.ok(salvage(null).data.description.length > 3);
});

test("LoRa: The Things Stack, ChirpStack i format genèric", () => {
  const ttn = { end_device_ids: { device_id: "lora-dic-llevant", dev_eui: "70B3D57ED0001234" }, received_at: "2026-12-17T08:00:00Z",
    uplink_message: { f_cnt: 42, decoded_payload: { wave_height: 4.2, wind_gust_ms: 25, battery: 3.6 }, rx_metadata: [{ gateway_ids: { gateway_id: "gw-port" }, rssi: -97, snr: 7.5 }] } };
  const cs = { deviceInfo: { devEui: "a84041000181c2d3", deviceName: "pluvio-petxina" }, time: "2026-12-17T08:05:00Z", fCnt: 7, object: { rain: "12,4", temperature: 14 }, rxInfo: [{ gatewayId: "gw2", rssi: -110, snr: -3 }] };
  const { uplinks, errors } = parseUplinks([ttn, cs, { sensorId: "s1", values: { gust: 96 } }, { foo: 1 }, { sensorId: "s2", values: { gust: 9999 } }]);
  assert.equal(uplinks.length, 3); assert.equal(errors.length, 2);
  assert.deepEqual(uplinks[0].values, { wave: 4.2, gust: 90 }); assert.deepEqual(uplinks[0].refs, ["lora-dic-llevant", "70B3D57ED0001234"]);
  assert.equal(uplinks[0].fcnt, 42); assert.equal(uplinks[0].gateway, "gw-port"); assert.ok(uplinks[0].ignored[0].startsWith("battery"));
  assert.deepEqual(uplinks[1].values, { rain1h: 12.4, temp: 14 }); assert.equal(uplinks[1].network, "chirpstack");
  assert.ok(errors[1].includes("fora de rang"));
  assert.deepEqual(readValues({ windDir: 400 }).values, {});
  assert.equal(cardinal(85), "E"); assert.equal(cardinal(350), "N"); assert.equal(cardinal(-90), "O");
});

test("alertes: llindars, finestra, nivell que no baixa i vincle amb l'impacte", () => {
  const th = DEFAULT_SETTINGS.thresholds; // vent 70/90/110
  assert.deepEqual(hits({ gust: 60, wave: 1 }, th), []);
  const [h1] = hits({ gust: 75, wind: 50 }, th);
  assert.deepEqual([h1.phenomenon, h1.level], ["vent", "groc"]);
  let a = applyHit(null, h1, "s1", "moll-costa", at(0));
  assert.equal(+a.window.to, +at(6)); assert.ok(a.predictedImpacts.includes("arbre"));
  a = applyHit(a, hits({ gust: 112 }, th)[0], "s2", "moll-costa", at(2));
  assert.equal(a.level, "vermell"); assert.equal(+a.window.to, +at(8)); assert.deepEqual(a.origin.sensorIds, ["s1", "s2"]); assert.equal(a.peak.value, 112);
  a = applyHit(a, hits({ gust: 72 }, th)[0], "s1", "moll-costa", at(3));
  assert.equal(a.level, "vermell"); assert.equal(a.peak.value, 112); assert.equal(+a.window.to, +at(9));
  const inc = { zoneId: "moll-costa", createdAt: at(4), impact: "arbre" as const, phenomenon: null };
  assert.ok(matchesImpact(a, inc));
  assert.ok(matchesImpact(a, { ...inc, createdAt: at(-0.5) })); // avisat just abans de la primera mesura
  assert.ok(!matchesImpact(a, { ...inc, createdAt: at(9.5) }));
  assert.ok(!matchesImpact(a, { ...inc, zoneId: "serrallo" }));
  assert.ok(!matchesImpact(a, { ...inc, impact: "fauna" }));
  assert.ok(matchesImpact(a, { ...inc, impact: "fauna", phenomenon: "vent" }));
  assert.ok(isHigh("vermell", "taronja") && isHigh("taronja", "taronja") && !isHigh("groc", "taronja"));
  assert.deepEqual(accuracy(["confirmada", "confirmada", "descartada", "activa"]), { confirmed: 2, discarded: 1, active: 1, pct: 67 });
  assert.equal(accuracy([]).pct, null);
});

test("ROSMIMAN: el CSV que torna i els seus estats", () => {
  const csv = '\uFEFF"OT_EMBAT";"REF_ROSMIMAN";"ESTADO";"HORAS";"COSTE_EUR"\r\n"OT-2026-0001";"RM-1";"Cerrada";"2,5";"1.200,50"\r\n"OT-2026-0002";"";"en curso";"";""\r\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2); assert.equal(rows[0].OT_EMBAT, "OT-2026-0001"); assert.equal(rows[1].ESTADO, "en curso");
  assert.equal(parseCsv("ot,estado\nOT-1,\"tancada, amb nota\"\n")[0].ESTADO, "tancada, amb nota");
  assert.equal(orderStatusFrom("Cerrada"), "feta"); assert.equal(orderStatusFrom("TANCADA"), "feta"); assert.equal(orderStatusFrom("en_curs"), "en_curs");
  assert.equal(orderStatusFrom("Anul·lada"), "cancellada"); assert.equal(orderStatusFrom("Cancel·lada"), "cancellada"); assert.equal(orderStatusFrom("pendiente"), "pendent"); assert.equal(orderStatusFrom("???"), null);
  assert.equal(numberFrom("1.200,50"), 1200.5); assert.equal(numberFrom("2,5"), 2.5); assert.equal(numberFrom("1.200"), 1200); assert.equal(numberFrom("12 h"), 12); assert.equal(numberFrom(""), null); assert.equal(numberFrom("-3"), null);
});

test("el model Pydantic dels fills té els mateixos camps que la barrera", async () => {
  const { readFile } = await import("node:fs/promises");
  const py = await readFile(new URL("../agents/python/embat_fill.py", import.meta.url), "utf8");
  const body = py.slice(py.indexOf("class Informe("), py.indexOf("def cos("));
  const fields = [...body.matchAll(/^ {4}(\w+): /gm)].map((m) => m[1]).sort();
  assert.deepEqual(fields, Object.keys(ingestSchema.shape).sort());
});

// ---------------------------------------------------------------- FILL TRUCADA (Twilio)
import { extractFromSpeech, summary } from "../src/lib/fill-trucada.ts";
import { afterDialTwiml, incomingTwiml, readTranscription, twilioSignature, validTwilio } from "../src/lib/twilio.ts";

test("Twilio: firma dels webhooks (exemple de la documentació de Twilio)", () => {
  const url = "https://example.com/myapp.php?foo=1&bar=2";
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+14158675310", Digits: "1234", From: "+14158675310", To: "+18005551212" };
  assert.equal(twilioSignature(url, params, "12345"), "L/OH5YylLD5NRKLltdqwSvS0BnU=");
  assert.ok(validTwilio("L/OH5YylLD5NRKLltdqwSvS0BnU=", ["https://altra.example/x", url], params, "12345"));
  assert.ok(!validTwilio("L/OH5YylLD5NRKLltdqwSvS0BnU=", [url], { ...params, Digits: "9" }, "12345"));
  assert.ok(!validTwilio(null, [url], params, "12345"));
});
test("Twilio: TwiML amb avís legal, transcripció de qui truca i pas al SAC", () => {
  const cfg = { lang: "ca-ES", engine: "google", model: "chirp_3", sayLang: "ca-ES", forwardTo: "+34977000000" };
  const x = incomingTwiml(cfg, "https://embat.example/api/telefon/transcripcio", "https://embat.example/api/telefon/entrada?pas=dial", "embat-CA1", ["Moll de Costa", "Ponts Petxina"]);
  assert.match(x, /^<\?xml/); assert.match(x, /es transcriu automàticament/); assert.match(x, /track="inbound_track"/); assert.match(x, /languageCode="ca-ES"/);
  assert.match(x, /partialResults="true"/); assert.match(x, /hints="Moll de Costa,Ponts Petxina"/); assert.match(x, /<Dial action="https:\/\/embat\.example\/api\/telefon\/entrada\?pas=dial"[^>]*>\+34977000000<\/Dial>/);
  const auto = incomingTwiml({ ...cfg, forwardTo: null, sayLang: "es-ES" }, "u", "d", "n", []);
  assert.match(auto, /Explique qué pasa/); assert.ok(!auto.includes("<Dial")); assert.ok(!auto.includes("hints="));
  assert.match(afterDialTwiml(cfg, "completed"), /<Hangup\/>/); assert.match(afterDialTwiml(cfg, "no-answer"), /Expliqui què passa/);
  assert.ok(!incomingTwiml(cfg, "u&<x>", "d", 'n"', []).includes("u&<x>"));
  assert.deepEqual(readTranscription('{"transcript":" Hola ","confidence":0.91}'), { text: "Hola", confidence: 0.91 });
  assert.deepEqual(readTranscription("no és json"), { text: "", confidence: null });
});
test("FILL TRUCADA: el que diu qui truca, en català o en castellà", () => {
  let x = extractFromSpeech("Hola, truco perquè ha caigut un arbre al Moll de Costa, davant del tinglado 2, i talla el pas. No hi ha ferits.");
  assert.deepEqual([x.impact, x.zoneId, x.blocks, x.danger], ["arbre", "moll-costa", true, false]);
  x = extractFromSpeech("Buenas, en el muelle de Castilla se ha caído una farola y hay cables en el suelo, hay peligro, con este viento");
  assert.deepEqual([x.impact, x.zoneId, x.danger, x.phenomenon], ["electric", "moll-castella", true, "vent"]);
  x = extractFromSpeech("Hi ha aigua a tot arreu sota els ponts de la Petxina, no es pot passar");
  assert.deepEqual([x.impact, x.zoneId, x.blocks], ["inundacio", "ponts-petxina", true]);
  assert.equal(extractFromSpeech("No hi ha aigua potable i fa molta calor").impact, "persones");
  x = extractFromSpeech("Hi ha una tanca caiguda entre el moll de Reus i el moll de Lleida");
  assert.equal(x.zoneId, null); assert.deepEqual(x.zoneCandidates.sort(), ["moll-lleida", "moll-reus"]); // ubicació vaga: decideix el SAC
  x = extractFromSpeech("Bon dia, li volia comentar una cosa");
  assert.deepEqual([x.impact, x.zoneId, x.danger, x.blocks], [null, null, false, false]); assert.ok(x.confidence < 0.9);
  assert.ok(extractFromSpeech("arbre al moll de costa").confidence < 0.9); // per regles, sempre ho revisa el SAC
  assert.equal(extractFromSpeech("Arbre caigut a la zona nova", [{ _id: "zona-nova", name: "Zona Nova" }]).zoneId, "zona-nova");
  assert.ok(summary("a ".repeat(400)).length <= 303);
  // Les frases del simulador de trucades
  x = extractFromSpeech("Hola, bon dia. Truco perquè amb el vent ha caigut un arbre al Moll de Costa, davant del tinglado dos. Talla tot el pas dels vianants i hi ha branques per terra. No hi ha ferits, però hi passa gent.");
  assert.deepEqual([x.impact, x.zoneId, x.phenomenon, x.blocks, x.danger], ["arbre", "moll-costa", "vent", true, false]);
  x = extractFromSpeech("Hola, buenos días. Llamo porque con el viento se ha caído un árbol en el muelle de Costa, delante del tinglado dos. Corta todo el paso de peatones y hay ramas por el suelo. No hay heridos, pero está pasando gente.");
  assert.deepEqual([x.impact, x.zoneId, x.phenomenon, x.blocks, x.danger], ["arbre", "moll-costa", "vent", true, false]);
  assert.equal(extractFromSpeech("No talla el pas").blocks, false);
});
