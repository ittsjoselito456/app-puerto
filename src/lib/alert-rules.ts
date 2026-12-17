/**
 * Alertes predictives de la mare. Sense IA: es comparen les mesures dels sensors amb els llindars del port.
 * Esquema propi (no és l'Excel): tipus previst, zona, nivell, finestra temporal, origen i estat.
 * Funcions pures; l'escriptura a la base de dades és a mare.ts.
 */
import { LEVELS, levelFor, type ImpactId, type LevelId, type Settings, type ThresholdId } from "./domain.ts";
import { METRICS, thresholdOf, type MetricId, type Values } from "./lora.ts";

/** Quins impactes sol provocar cada fenomen al port: és el «tipus previst» de l'alerta. */
export const PREDICTED: Record<ThresholdId, ImpactId[]> = {
  vent: ["arbre", "mobiliari", "edifici", "electric", "moll", "via"],
  onatge: ["moll", "via", "inundacio"],
  pluja: ["inundacio", "via", "electric", "edifici"],
  temperatura: ["persones", "electric"],
};
/** Finestra en què s'esperen impactes: des de la primera mesura per sobre del llindar fins a 6 h després de l'última. */
export const WINDOW_AFTER_H = 6;
/** Un impacte avisat una mica abans de la primera mesura també confirma l'alerta. */
export const LEAD_H = 1;
const H = 3600_000;

export const levelRank = (l: LevelId) => (Object.keys(LEVELS) as LevelId[]).indexOf(l);
export const isHigh = (l: LevelId, from: LevelId) => levelRank(l) >= levelRank(from);

export interface Hit { metric: MetricId; phenomenon: ThresholdId; level: LevelId; value: number }
/** Mesures que superen algun llindar. Si un fenomen en té diverses, es queda la de nivell més alt. */
export function hits(values: Values, thresholds: Settings["thresholds"]): Hit[] {
  const best = new Map<ThresholdId, Hit>();
  for (const [m, v] of Object.entries(values) as [MetricId, number][]) {
    const t = thresholdOf(m);
    if (!t || v == null) continue;
    const level = levelFor(v, thresholds[t]);
    if (!level) continue;
    const prev = best.get(t);
    if (!prev || levelRank(level) > levelRank(prev.level) || (level === prev.level && v > prev.value)) best.set(t, { metric: m, phenomenon: t, level, value: v });
  }
  return [...best.values()];
}

export interface AlertReading<D = Date> { sensorId: string; metric: MetricId; value: number; unit: string; at: D }
export interface AlertCore {
  phenomenon: ThresholdId; predictedImpacts: ImpactId[]; zoneId: string; level: LevelId;
  window: { from: Date; to: Date }; origin: { sensorIds: string[]; readings: AlertReading[] }; peak: AlertReading;
}

/** Alerta nova o actualitzada amb una mesura. Mai baixa de nivell: el nivell és el màxim assolit. */
export function applyHit(prev: AlertCore | null, hit: Hit, sensorId: string, zoneId: string, at: Date): AlertCore {
  const r: AlertReading = { sensorId, metric: hit.metric, value: hit.value, unit: METRICS[hit.metric].unit, at };
  if (!prev) {
    return { phenomenon: hit.phenomenon, predictedImpacts: PREDICTED[hit.phenomenon], zoneId, level: hit.level, window: { from: at, to: new Date(+at + WINDOW_AFTER_H * H) }, origin: { sensorIds: [sensorId], readings: [r] }, peak: r };
  }
  const higher = levelRank(hit.level) > levelRank(prev.level);
  return {
    ...prev,
    level: higher ? hit.level : prev.level,
    window: { from: new Date(Math.min(+prev.window.from, +at)), to: new Date(Math.max(+prev.window.to, +at + WINDOW_AFTER_H * H)) },
    origin: { sensorIds: [...new Set([...prev.origin.sensorIds, sensorId])], readings: [...prev.origin.readings, r].slice(-40) },
    peak: hit.value > prev.peak.value ? r : prev.peak,
  };
}

/** Confirmada = vinculada a un impacte: mateixa zona, dins de la finestra i del tipus previst o del mateix fenomen. */
export function matchesImpact(a: Pick<AlertCore, "zoneId" | "phenomenon" | "predictedImpacts" | "window">, i: { zoneId: string; createdAt: Date; impact: ImpactId; phenomenon: string | null }) {
  if (a.zoneId !== i.zoneId) return false;
  if (+i.createdAt < +a.window.from - LEAD_H * H || +i.createdAt > +a.window.to) return false;
  return i.phenomenon === a.phenomenon || a.predictedImpacts.includes(i.impact);
}

/** Encert de la mare: de les alertes ja decidides, quantes han acabat en un impacte real. */
export function accuracy(statuses: string[]) {
  const confirmed = statuses.filter((s) => s === "confirmada").length, discarded = statuses.filter((s) => s === "descartada").length;
  return { confirmed, discarded, active: statuses.length - confirmed - discarded, pct: confirmed + discarded ? Math.round((confirmed / (confirmed + discarded)) * 100) : null };
}
