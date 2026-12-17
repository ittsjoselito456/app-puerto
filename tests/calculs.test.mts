import assert from "node:assert/strict";
import { test } from "node:test";
import { distance, downtime, median, operability, recoveryCurve, type Span } from "../src/lib/costs.ts";
import { IMPACT_IDS, IMPACTS, PHENOMENON_IDS, can, initialSeverity, levelFor, priorityOf, protocolFor } from "../src/lib/domain.ts";
import { duration, parseNumber } from "../src/lib/format.ts";

const zones = [{ _id: "a", criticality: 3, costHour: 1000 }, { _id: "b", criticality: 1, costHour: 200 }];
const t = (h: number) => new Date(Date.UTC(2026, 0, 1, h));

test("cost d'inactivitat: hores x cost per hora x activitat perduda", () => {
  const spans: Span[] = [{ zoneId: "a", status: "aturat", from: t(1), to: t(3) }, { zoneId: "a", status: "limitat", from: t(3), to: t(5) }, { zoneId: "b", status: "aturat", from: t(4), to: null }];
  const r = downtime(spans, zones, 0.4, t(0), t(6));
  assert.equal(r.byZone.a.cost, 2 * 1000 + 2 * 1000 * 0.4);
  assert.equal(r.byZone.b.cost, 2 * 200); // encara aturada: compta fins ara
  assert.equal(r.cost, 3200);
  assert.equal(r.hours, 6);
});
test("el cost només compta dins del període demanat", () => {
  const spans: Span[] = [{ zoneId: "a", status: "aturat", from: t(0), to: t(10) }];
  assert.equal(downtime(spans, zones, 0.4, t(2), t(4)).cost, 2000);
  assert.equal(downtime(spans, zones, 0.4, t(11), t(12)).cost, 0);
});
test("operativitat ponderada per la importància de la zona", () => {
  assert.equal(operability(zones, () => "operatiu", 0.4), 100);
  assert.equal(operability(zones, (z) => (z === "a" ? "aturat" : "operatiu"), 0.4), 25);
  assert.equal(operability([], () => "aturat", 0.4), 100);
});
test("corba de recuperació: baixa i torna al 100 %", () => {
  const c = recoveryCurve([{ zoneId: "a", status: "aturat", from: t(1), to: t(3) }], zones, 0.4, t(0), t(5));
  assert.deepEqual(c.map((p) => p.v), [100, 25, 100, 100]);
});
test("mediana i distància", () => {
  assert.equal(median([]), null);
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  const d = distance([1.2365, 41.1035], [1.2365, 41.1045]); // una mil·lèsima de grau de latitud
  assert.ok(Math.abs(d - 111.2) < 0.5);
});
test("prioritat: el perill per a les persones sempre puja", () => {
  assert.equal(priorityOf({ severity: 5, criticality: 3, danger: true, blocks: true }), "P1");
  assert.equal(priorityOf({ severity: 4, criticality: 1, danger: true, blocks: false }), "P1");
  assert.equal(priorityOf({ severity: 2, criticality: 1, danger: false, blocks: false }), "P4");
  const order = ["P4", "P3", "P2", "P1"];
  for (let severity = 1; severity <= 5; severity++) for (let criticality = 1; criticality <= 3; criticality++) {
    const base = { severity, criticality, danger: false, blocks: false };
    assert.ok(order.indexOf(priorityOf({ ...base, danger: true })) >= order.indexOf(priorityOf(base)));
  }
});
test("severitat inicial entre 1 i 5 per a tots els impactes", () => {
  for (const i of IMPACT_IDS) for (const d of [true, false]) for (const b of [true, false]) { const s = initialSeverity(i, d, b); assert.ok(s >= 1 && s <= 5, `${i}: ${s}`); }
});
test("nivell d'avís segons els llindars", () => {
  assert.equal(levelFor(69, [70, 90, 110]), null);
  assert.equal(levelFor(70, [70, 90, 110]), "groc");
  assert.equal(levelFor(95, [70, 90, 110]), "taronja");
  assert.equal(levelFor(110, [70, 90, 110]), "vermell");
});
test("cada fenomen té protocol i cada impacte té passos", () => {
  for (const p of PHENOMENON_IDS) { const l = protocolFor(p); assert.ok(l.length >= 10); assert.equal(new Set(l.map((x) => x.id)).size, l.length); }
  for (const i of IMPACT_IDS) assert.ok(IMPACTS[i].steps.length >= 3);
});
test("permisos: ningú extern veu dades personals", () => {
  for (const r of ["extern", "operatiu", "direccio"] as const) assert.equal(can(r, "dadesPersonals"), false);
  assert.equal(can("admin", "configura"), true);
  assert.equal(can("coordinacio", "configura"), false);
});
test("imports escrits a mà", () => {
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("1.200"), 1200);
  assert.equal(parseNumber("1.200,50"), 1200.5);
  assert.equal(parseNumber("1200.5"), 1200.5);
  assert.equal(parseNumber("12.345.678"), 12345678);
  assert.ok(Number.isNaN(parseNumber("mil")));
});
test("durades llegibles", () => {
  assert.equal(duration(45), "45 min");
  assert.equal(duration(60), "1 h");
  assert.equal(duration(200), "3 h 20 min");
  assert.equal(duration(4320), "3 dies");
});
