/**
 * Xarxa LoRa (la «mare»): vocabulari de mesures i lectura dels missatges que envia el servidor de xarxa.
 * El xifratge AES-128 de LoRaWAN el desfà el servidor de xarxa (The Things Stack, ChirpStack...):
 * aquí arriba la càrrega ja descodificada per HTTPS i amb clau d'API. Funcions pures.
 */
import type { PhenomenonId, ThresholdId } from "./domain.ts";

export const METRICS = {
  wind: { label: "Vent mitjà", unit: "km/h", phenomenon: "vent", min: 0, max: 300 },
  gust: { label: "Ratxa", unit: "km/h", phenomenon: "vent", threshold: "vent", min: 0, max: 400 },
  windDir: { label: "Direcció del vent", unit: "°", phenomenon: "vent", min: 0, max: 360 },
  wave: { label: "Alçada d'ona", unit: "m", phenomenon: "onatge", threshold: "onatge", min: 0, max: 30 },
  wavePeriod: { label: "Període d'ona", unit: "s", phenomenon: "onatge", min: 0, max: 30 },
  rain1h: { label: "Pluja en 1 hora", unit: "mm", phenomenon: "pluja", threshold: "pluja", min: 0, max: 500 },
  rainAcc: { label: "Pluja acumulada", unit: "mm", phenomenon: "pluja", min: 0, max: 2000 },
  temp: { label: "Temperatura", unit: "°C", phenomenon: "temperatura", threshold: "temperatura", min: -30, max: 60 },
  seaLevel: { label: "Nivell del mar", unit: "m", phenomenon: "nivell_mar", min: -5, max: 5 },
  current: { label: "Corrent", unit: "nusos", phenomenon: "corrents", min: 0, max: 20 },
  visibility: { label: "Visibilitat", unit: "m", phenomenon: "boira", min: 0, max: 100_000 },
} as const satisfies Record<string, { label: string; unit: string; phenomenon: PhenomenonId; threshold?: ThresholdId; min: number; max: number }>;
export type MetricId = keyof typeof METRICS;
export const METRIC_IDS = Object.keys(METRICS) as [MetricId, ...MetricId[]];
export type Values = Partial<Record<MetricId, number>>;
export const thresholdOf = (m: MetricId): ThresholdId | null => ("threshold" in METRICS[m] ? (METRICS[m] as { threshold: ThresholdId }).threshold : null);

/** Noms habituals als descodificadors dels fabricants. El factor converteix la unitat (m/s -> km/h). */
const ALIASES: Record<string, [MetricId, number?]> = {
  wind_speed: ["wind"], windspeed: ["wind"], wind_avg: ["wind"], wind_speed_ms: ["wind", 3.6],
  wind_gust: ["gust"], windgust: ["gust"], gust_speed: ["gust"], wind_gust_ms: ["gust", 3.6], gust_ms: ["gust", 3.6],
  wind_direction: ["windDir"], winddirection: ["windDir"], wind_dir: ["windDir"],
  wave_height: ["wave"], waveheight: ["wave"], hs: ["wave"], wave_period: ["wavePeriod"], waveperiod: ["wavePeriod"], tp: ["wavePeriod"],
  rain: ["rain1h"], rain_1h: ["rain1h"], rainfall: ["rain1h"], precipitation: ["rain1h"], rain_acc: ["rainAcc"], rain_total: ["rainAcc"],
  temperature: ["temp"], air_temperature: ["temp"], temp_c: ["temp"],
  sea_level: ["seaLevel"], sealevel: ["seaLevel"], water_level: ["seaLevel"], tide: ["seaLevel"],
  current_speed: ["current"], visibility_m: ["visibility"],
};

export interface Uplink {
  refs: string[]; at: Date | null; values: Values; ignored: string[];
  network: "ttn" | "chirpstack" | "generic"; fcnt: number | null; rssi: number | null; snr: number | null; gateway: string | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const date = (v: unknown) => { const d = typeof v === "string" ? new Date(v) : null; return d && !Number.isNaN(+d) ? d : null; };

/** Converteix la càrrega descodificada en mesures conegudes. El que no s'entén o surt de rang es descarta i s'explica. */
export function readValues(payload: unknown): { values: Values; ignored: string[] } {
  const values: Values = {}, ignored: string[] = [];
  for (const [k, raw] of Object.entries(obj(payload) ?? {})) {
    const direct = (METRIC_IDS as string[]).includes(k) ? ([k as MetricId] as [MetricId, number?]) : ALIASES[k.toLowerCase()];
    const v = typeof raw === "string" ? Number(raw.replace(",", ".")) : raw;
    if (!direct) { ignored.push(`${k}: mesura desconeguda`); continue; }
    if (typeof v !== "number" || !Number.isFinite(v)) { ignored.push(`${k}: no és un número`); continue; }
    const [m, factor = 1] = direct, x = Math.round(v * factor * 100) / 100, { min, max } = METRICS[m];
    if (x < min || x > max) { ignored.push(`${k}: ${x} fora de rang (${min} a ${max} ${METRICS[m].unit})`); continue; }
    values[m] = x;
  }
  return { values, ignored };
}

/** Accepta el format de The Things Stack (v3), el de ChirpStack (v4) i un de genèric, un a un o en llista. */
export function parseUplinks(body: unknown): { uplinks: Uplink[]; errors: string[] } {
  const list = Array.isArray(body) ? body : [body];
  const uplinks: Uplink[] = [], errors: string[] = [];
  list.slice(0, 500).forEach((item, i) => {
    const b = obj(item);
    const ttn = obj(b?.end_device_ids), up = obj(b?.uplink_message), cs = obj(b?.deviceInfo);
    let u: Omit<Uplink, "values" | "ignored"> & { payload: unknown } | null = null;
    if (ttn && up) {
      const rx = obj((up.rx_metadata as unknown[] | undefined)?.[0]);
      u = { network: "ttn", refs: [str(ttn.device_id), str(ttn.dev_eui)].filter((x): x is string => !!x), at: date(up.received_at) ?? date(b?.received_at),
        payload: up.decoded_payload, fcnt: numOrNull(up.f_cnt), rssi: numOrNull(rx?.rssi), snr: numOrNull(rx?.snr), gateway: str(obj(rx?.gateway_ids)?.gateway_id) };
    } else if (cs) {
      const rx = obj((b?.rxInfo as unknown[] | undefined)?.[0]);
      u = { network: "chirpstack", refs: [str(cs.devEui), str(cs.deviceName)].filter((x): x is string => !!x), at: date(b?.time),
        payload: b?.object, fcnt: numOrNull(b?.fCnt), rssi: numOrNull(rx?.rssi), snr: numOrNull(rx?.snr), gateway: str(rx?.gatewayId) };
    } else if (b && str(b.sensorId)) {
      u = { network: "generic", refs: [str(b.sensorId)!], at: date(b.at), payload: b.values, fcnt: numOrNull(b.fcnt), rssi: numOrNull(b.rssi), snr: numOrNull(b.snr), gateway: str(b.gateway) };
    }
    if (!u || !u.refs.length) { errors.push(`Missatge ${i + 1}: format desconegut. Cal sensorId i values, o el format de The Things Stack o de ChirpStack.`); return; }
    const { payload, ...rest } = u;
    const { values, ignored } = readValues(payload);
    if (!Object.keys(values).length) { errors.push(`Missatge ${i + 1} (${u.refs[0]}): cap mesura vàlida${ignored.length ? `. ${ignored.join("; ")}` : ""}`); return; }
    uplinks.push({ ...rest, values, ignored });
  });
  return { uplinks, errors };
}

/** Graus a punts cardinals, com al Registre d'impactes. */
export function cardinal(deg: number) {
  return ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
