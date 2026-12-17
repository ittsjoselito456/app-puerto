import "server-only";
import { publish } from "./bus";
import { getSettings, type Store } from "./db";
import { PORT_CENTER } from "./domain";
import type { Weather, WeatherHour } from "./types";

const FRESH = 15 * 60_000;
const [LAT, LON] = PORT_CENTER;

/** Previsió real d'Open-Meteo (sense clau). Dades CC BY 4.0. */
async function fetchLive(): Promise<Weather> {
  const q = `latitude=${LAT}&longitude=${LON}&timezone=GMT&forecast_days=3&past_hours=0`;
  const get = async (u: string) => {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
    return r.json();
  };
  const [f, m] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation&hourly=wind_gusts_10m,precipitation,temperature_2m`),
    get(`https://marine-api.open-meteo.com/v1/marine?${q}&current=wave_height,wave_period&hourly=wave_height`).catch(() => null),
  ]);
  const waves = new Map<string, number>((m?.hourly?.time ?? []).map((t: string, i: number) => [t, m.hourly.wave_height[i]]));
  const from = Date.now() - 3600_000;
  const hours: WeatherHour[] = (f.hourly.time as string[]).map((t, i) => ({
    t: `${t}:00Z`, gust: Math.round(f.hourly.wind_gusts_10m[i]), rain: f.hourly.precipitation[i], temp: Math.round(f.hourly.temperature_2m[i]), wave: waves.get(t) ?? null,
  })).filter((h) => +new Date(h.t) >= from).slice(0, 49);
  const c = f.current;
  return {
    _id: "actual", fetchedAt: new Date(), source: "Open-Meteo", live: true, hours,
    now: {
      temp: Math.round(c.temperature_2m), wind: Math.round(c.wind_speed_10m), gust: Math.round(c.wind_gusts_10m), dir: Math.round(c.wind_direction_10m),
      rain: c.precipitation, wave: m?.current?.wave_height ?? null, wavePeriod: m?.current?.wave_period ?? null,
    },
  };
}

/** Temporal de llevant inventat, coherent amb l'episodi de demostració. Sempre s'etiqueta com a simulat. */
function simulated(): Weather {
  const start = Math.floor(Date.now() / 3600_000) * 3600_000;
  const bump = (h: number, peak: number, at: number, w: number, base: number) => base + (peak - base) * Math.exp(-((h - at) ** 2) / (2 * w * w));
  const hours = Array.from({ length: 49 }, (_, h) => ({
    t: new Date(start + h * 3600_000).toISOString(),
    gust: Math.round(bump(h, 96, 4, 9, 22) + 3 * Math.sin(h * 1.7)),
    rain: Math.max(0, Math.round((bump(h, 17, 7, 4, 0) + Math.sin(h * 2.3)) * 10) / 10),
    temp: Math.round(12 + 2.5 * Math.sin(((h - 4) / 24) * 2 * Math.PI)),
    wave: Math.round((bump(h, 4.3, 7, 11, 0.7) + 0.08 * Math.sin(h * 1.3)) * 10) / 10,
  }));
  const n = hours[0];
  return {
    _id: "actual", fetchedAt: new Date(), source: "Simulació", live: false, hours,
    now: { temp: n.temp, wind: Math.round(n.gust * 0.62), gust: n.gust, dir: 85, rain: n.rain, wave: n.wave, wavePeriod: 8.4 },
  };
}

export async function getWeather(s: Store): Promise<Weather | null> {
  const { weatherMode } = await getSettings(s);
  if (weatherMode === "simulada") return simulated();
  const cached = await s.weather.findOne({ _id: "actual" });
  if (cached && Date.now() - +cached.fetchedAt < FRESH) return cached;
  try {
    const w = await fetchLive();
    await s.weather.replaceOne({ _id: "actual" }, w, { upsert: true });
    publish({ topic: "meteo" });
    return w;
  } catch (e) {
    console.warn("[meteo]", e instanceof Error ? e.message : e);
    return cached ? { ...cached, live: false } : null; // sense connexió: última dada coneguda
  }
}