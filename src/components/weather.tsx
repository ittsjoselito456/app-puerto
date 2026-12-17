"use client";
import { Navigation, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useApi } from "@/lib/client";
import { LEVELS, PHENOMENA, THRESHOLD_INFO, levelFor, type LevelId, type PhenomenonId, type Settings, type ThresholdId } from "@/lib/domain";
import { fmtDateTime, fmtTime, num, windDir } from "@/lib/format";
import type { Weather } from "@/lib/types";
import { useApp } from "./app";
import { ForecastChart } from "./charts";
import { OpenEventDialog } from "./event-forms";
import { Button, LevelBadge, Loading, Pill, Section } from "./ui";

const PICK: Record<ThresholdId, (h: Weather["hours"][number]) => number | null> = { vent: (h) => h.gust, onatge: (h) => h.wave, pluja: (h) => h.rain, temperatura: (h) => h.temp };
export interface Alert { phenomenon: PhenomenonId & ThresholdId; level: LevelId; from: string; peak: number; at: string }
/** Compara la previsió amb els llindars i diu què s'acosta. */
export function forecastAlerts(w: Weather<string>, s: Settings): Alert[] {
  return (Object.keys(THRESHOLD_INFO) as ThresholdId[]).flatMap((k) => {
    const hs = w.hours.map((h) => ({ t: h.t, v: PICK[k](h) })).filter((h): h is { t: string; v: number } => h.v != null);
    const over = hs.filter((h) => h.v >= s.thresholds[k][0]);
    if (!over.length) return [];
    const top = over.reduce((a, b) => (b.v > a.v ? b : a));
    return [{ phenomenon: k, level: levelFor(top.v, s.thresholds[k])!, from: over[0].t, peak: top.v, at: top.t }];
  }).sort((a, b) => Object.keys(LEVELS).indexOf(b.level) - Object.keys(LEVELS).indexOf(a.level));
}
export function WeatherPanel({ className }: { className?: string }) {
  const { settings, activeEvent, can } = useApp();
  const { data } = useApi<{ weather: Weather<string> | null }>("/api/weather");
  const [open, setOpen] = useState<Alert | null>(null);
  const w = data?.weather;
  if (!data) return <Section title="Previsió a 48 hores" className={className}><Loading rows={3} /></Section>;
  if (!w) return <Section title="Previsió a 48 hores" className={className}><p className="text-muted">Ara mateix no es pot consultar la previsió. Es tornarà a provar automàticament.</p></Section>;
  const alerts = forecastAlerts(w, settings);
  const limits = (k: ThresholdId) => settings.thresholds[k].map((v, i) => ({ v, label: Object.values(LEVELS)[i].label }));
  const fresh = alerts.filter((a) => activeEvent?.phenomenon !== a.phenomenon);
  return (
    <Section title="Previsió a 48 hores" className={className} aside={w.source === "Simulació" ? <Pill className="bg-warn-soft text-warn">Dades simulades</Pill> : <span className="text-[.87rem] text-muted">{w.live ? "En directe" : "Última dada"} · {w.source} · {fmtTime(w.fetchedAt)}</span>}>
      <dl className="mb-3 flex flex-wrap gap-x-7 gap-y-2">
        <div><dt className="text-[.87rem] text-muted">Vent ara</dt><dd className="tnum flex items-center gap-1.5 text-[1.07rem] font-semibold">{num(w.now.wind)} km/h {windDir(w.now.dir)}<Navigation size={14} style={{ transform: `rotate(${w.now.dir + 135}deg)` }} aria-hidden /></dd></div>
        <div><dt className="text-[.87rem] text-muted">Ratxa</dt><dd className="tnum text-[1.07rem] font-semibold">{num(w.now.gust)} km/h</dd></div>
        {w.now.wave != null && <div><dt className="text-[.87rem] text-muted">Onada</dt><dd className="tnum text-[1.07rem] font-semibold">{num(w.now.wave, 1)} m</dd></div>}
        <div><dt className="text-[.87rem] text-muted">Pluja</dt><dd className="tnum text-[1.07rem] font-semibold">{num(w.now.rain, 1)} mm</dd></div>
        <div><dt className="text-[.87rem] text-muted">Temperatura</dt><dd className="tnum text-[1.07rem] font-semibold">{num(w.now.temp)} °C</dd></div>
      </dl>
      {fresh.slice(0, 2).map((a) => (
        <div key={a.phenomenon} className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-warn-soft px-3 py-2.5">
          <TriangleAlert size={18} className="shrink-0 text-warn" aria-hidden /><LevelBadge l={a.level} />
          <span className="min-w-40 flex-1">{PHENOMENA[a.phenomenon].long}: fins a <b className="tnum font-semibold">{num(a.peak, 1)} {THRESHOLD_INFO[a.phenomenon].unit}</b>, {fmtDateTime(a.at)}</span>
          {can("episodis") && !activeEvent && <Button size="sm" onClick={() => setOpen(a)}>Obre un episodi</Button>}
        </div>
      ))}
      <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
        <div><h3 className="font-semibold">Ratxa de vent <span className="font-normal text-muted">km/h</span></h3><ForecastChart data={w.hours.map((h) => ({ t: h.t, v: h.gust }))} unit="km/h" limits={limits("vent")} color="var(--series-1)" /></div>
        {w.hours.some((h) => h.wave != null)
          ? <div><h3 className="font-semibold">Alçada d'ona <span className="font-normal text-muted">m</span></h3><ForecastChart data={w.hours.flatMap((h) => (h.wave == null ? [] : [{ t: h.t, v: h.wave }]))} unit="m" digits={1} limits={limits("onatge")} color="var(--series-1)" /></div>
          : <div><h3 className="font-semibold">Pluja <span className="font-normal text-muted">mm/h</span></h3><ForecastChart data={w.hours.map((h) => ({ t: h.t, v: h.rain }))} unit="mm" digits={1} limits={limits("pluja")} color="var(--series-1)" /></div>}
      </div>
      {open && <OpenEventDialog onClose={() => setOpen(null)} preset={{ phenomenon: open.phenomenon, level: open.level }} />}
    </Section>
  );
}