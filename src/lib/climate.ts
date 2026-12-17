import "server-only";
import { publish } from "./bus";
import { distance } from "./costs";
import type { Store } from "./db";
import { PHENOMENA, type PhenomenonId } from "./domain";
import { cardinal, readValues, type MetricId, type Values } from "./lora";
import type { ClimateValue, Incident, IncidentClimate } from "./types";

/**
 * Pas 1 del pare: completar el clima. És un script, sense IA, amb fonts fixes i en aquest ordre:
 * APT -> Puertos del Estado -> sensors LoRa. Per a cada paràmetre es queda la primera font que el té
 * a l'hora en què va començar l'impacte, i desa valor + font + hora.
 */
type Agg = "near" | "max" | "min";
const PARAM_METRIC: Record<string, [MetricId, Agg]> = {
  "vent.intensitat": ["wind", "near"], "vent.ratxa": ["gust", "max"], "vent.direccio": ["windDir", "near"],
  "onatge.alcada": ["wave", "max"], "onatge.periode": ["wavePeriod", "near"],
  "pluja.acumulada": ["rainAcc", "max"], "pluja.intensitat": ["rain1h", "max"],
  "temperatura.maxima": ["temp", "max"], "temperatura.minima": ["temp", "min"],
  "nivell_mar.marea": ["seaLevel", "max"], "corrents.intensitat": ["current", "max"], "boira.visibilitat": ["visibility", "min"],
};
/** Si no se sap el fenomen, es desa una foto general del temps en aquell moment. */
const GENERAL: PhenomenonId[] = ["vent", "onatge", "pluja", "temperatura"];
/** Mesures que compten: des d'una hora abans de l'impacte fins a mitja hora després. */
const BEFORE = 60 * 60_000, AFTER = 30 * 60_000;
/** Sensors LoRa més enllà d'aquesta distància no representen el lloc de l'impacte. */
const MAX_SENSOR_M = 3000;

interface Need { param: string; label: string; unit: string; metric: MetricId; agg: Agg }
interface Series { source: ClimateValue["source"]; sourceId: string; readings: { at: Date; values: Values }[] }

function needsFor(ph: PhenomenonId | null): Need[] {
  return (ph ? [ph] : GENERAL).flatMap((p) => PHENOMENA[p].params.flatMap((x) => {
    const m = PARAM_METRIC[`${p}.${x.k}`];
    return m ? [{ param: `${p}.${x.k}`, label: x.label, unit: x.unit, metric: m[0], agg: m[1] }] : [];
  }));
}

/**
 * Fonts externes (APT i Puertos del Estado). Cada port hi posa un petit servei que respon, per a una posició i
 * un interval, en aquest format: {"station": "...", "readings": [{"at": "ISO", "values": {"gust": 96, ...}}]}.
 * Els noms de les mesures són els mateixos que els dels sensors (vegeu docs/AGENTS-IA.md).
 */
async function external(source: "APT" | "Puertos del Estado", url: string | undefined, token: string | undefined, lat: number, lon: number, from: Date, to: Date): Promise<Series[]> {
  if (!url) return [];
  try {
    const q = new URLSearchParams({ lat: String(lat), lon: String(lon), from: from.toISOString(), to: to.toISOString() });
    const r = await fetch(`${url}${url.includes("?") ? "&" : "?"}${q}`, { signal: AbortSignal.timeout(4000), cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { station?: string; readings?: { at?: string; values?: unknown }[] };
    const readings = (j.readings ?? []).flatMap((x) => {
      const at = new Date(String(x.at)), { values } = readValues(x.values);
      return Number.isNaN(+at) ? [] : [{ at, values }];
    });
    return [{ source, sourceId: String(j.station ?? source).slice(0, 60), readings }];
  } catch (e) {
    console.warn(`[clima] ${source}:`, e instanceof Error ? e.message : e);
    return [];
  }
}

/** Sensors LoRa propis: primer els de la mateixa zona, després els més propers. */
async function lora(s: Store, zoneId: string, lat: number, lon: number, from: Date, to: Date): Promise<Series[]> {
  const sensors = (await s.sensors.find({ active: true }).toArray())
    .map((x) => ({ x, d: x.zoneId === zoneId ? -1 : distance([lon, lat], [x.lon, x.lat]) }))
    .filter((o) => o.d <= MAX_SENSOR_M).sort((a, b) => a.d - b.d).map((o) => o.x);
  if (!sensors.length) return [];
  const rows = await s.readings.find({ sensorId: { $in: sensors.map((x) => x._id) }, at: { $gte: from, $lte: to } }, { projection: { sensorId: 1, at: 1, values: 1 } }).toArray();
  return sensors.map((x) => ({ source: "LoRa" as const, sourceId: x._id, readings: rows.filter((r) => r.sensorId === x._id) }));
}

function pick(series: Series[], n: Need, at: Date): ClimateValue | null {
  for (const sr of series) {
    const xs = sr.readings.filter((r) => r.values[n.metric] != null);
    if (!xs.length) continue;
    const best = n.agg === "near"
      ? xs.reduce((a, b) => (Math.abs(+b.at - +at) < Math.abs(+a.at - +at) ? b : a))
      : xs.reduce((a, b) => ((n.agg === "max" ? b.values[n.metric]! > a.values[n.metric]! : b.values[n.metric]! < a.values[n.metric]!) ? b : a));
    const v = best.values[n.metric]!;
    return { param: n.param, label: n.label, value: n.metric === "windDir" ? cardinal(v) : String(Math.round(v * 10) / 10), unit: n.metric === "windDir" ? "" : n.unit, source: sr.source, sourceId: sr.sourceId, at: best.at };
  }
  return null;
}

export async function climateFor(s: Store, i: Pick<Incident, "zoneId" | "loc" | "phenomenon" | "createdAt">, reported: Record<string, string> = {}): Promise<IncidentClimate> {
  const [lon, lat] = i.loc.coordinates, at = new Date(i.createdAt);
  const from = new Date(+at - BEFORE), to = new Date(+at + AFTER);
  const { CLIMA_APT_URL, CLIMA_APT_TOKEN, CLIMA_PDE_URL, CLIMA_PDE_TOKEN } = process.env;
  const [apt, pde, own] = await Promise.all([
    external("APT", CLIMA_APT_URL, CLIMA_APT_TOKEN, lat, lon, from, to),
    external("Puertos del Estado", CLIMA_PDE_URL, CLIMA_PDE_TOKEN, lat, lon, from, to),
    lora(s, i.zoneId, lat, lon, from, to),
  ]);
  const chain = [...apt, ...pde, ...own]; // l'ordre de l'esquema
  const needs = needsFor(i.phenomenon);
  const values = needs.map((n) => pick(chain, n, at)).filter((x): x is ClimateValue => !!x);
  const missing = needs.filter((n) => !values.some((v) => v.param === n.param)).map((n) => n.label);
  return { at, values, reported, missing, completedAt: new Date() };
}

/** Desa el resultat a la incidència i ho explica al seguiment. Torna a calcular-ho si es crida de nou (per exemple, si canvia el fenomen). */
export async function completeClimate(s: Store, id: string, reported?: Record<string, string>) {
  const i = await s.incidents.findOne({ _id: id }, { projection: { zoneId: 1, loc: 1, phenomenon: 1, createdAt: 1, climate: 1 } });
  if (!i) return null;
  const c = await climateFor(s, i, reported ?? i.climate?.reported ?? {});
  const text = c.values.length
    ? `Dades climàtiques: ${c.values.map((v) => `${v.label.toLowerCase()} ${v.value}${v.unit ? ` ${v.unit}` : ""} (${v.source})`).join(", ")}`
    : "Cap font fixa (APT, Puertos del Estado o sensors LoRa) té mesures d'aquella hora i lloc";
  await s.incidents.updateOne({ _id: id }, { $set: { climate: c }, $push: { timeline: { at: new Date(), by: "Embat (pare)", kind: "sistema", text } } });
  publish({ topic: "incidencies", id });
  return c;
}
