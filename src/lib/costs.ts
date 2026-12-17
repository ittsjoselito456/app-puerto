/** Càlculs d'operativitat i cost. Funcions pures: es fan servir al servidor i als tests. */
export type Op = "operatiu" | "limitat" | "aturat";
export interface Span { zoneId: string; status: Op; from: Date; to: Date | null }
export interface ZoneInfo { _id: string; criticality: number; costHour: number }

/** Quina part de l'activitat es perd: 0 operativa, `limited` limitada, 1 aturada. */
export const loss = (st: Op, limited: number) => (st === "aturat" ? 1 : st === "limitat" ? limited : 0);

/** Percentatge d'operativitat del port en un instant, ponderat per la importància de cada zona. */
export function operability(zones: ZoneInfo[], statusOf: (id: string) => Op, limited: number) {
  const total = zones.reduce((a, z) => a + z.criticality, 0);
  if (!total) return 100;
  const lost = zones.reduce((a, z) => a + z.criticality * loss(statusOf(z._id), limited), 0);
  return Math.round(((total - lost) / total) * 1000) / 10;
}

export interface Downtime { cost: number; hours: number; byZone: Record<string, { cost: number; hours: number }> }
/** Cost d'inactivitat = hores afectades x cost per hora de la zona x part d'activitat perduda. */
export function downtime(spans: Span[], zones: ZoneInfo[], limited: number, from: Date, to: Date): Downtime {
  const out: Downtime = { cost: 0, hours: 0, byZone: {} };
  const info = new Map(zones.map((z) => [z._id, z]));
  for (const sp of spans) {
    const z = info.get(sp.zoneId);
    const l = loss(sp.status, limited);
    if (!z || !l) continue;
    const a = Math.max(+sp.from, +from), b = Math.min(sp.to ? +sp.to : +to, +to);
    if (b <= a) continue;
    const h = (b - a) / 3600_000, c = h * z.costHour * l;
    out.hours += h; out.cost += c;
    const e = (out.byZone[sp.zoneId] ??= { cost: 0, hours: 0 });
    e.hours += h; e.cost += c;
  }
  out.cost = Math.round(out.cost);
  out.hours = Math.round(out.hours * 10) / 10;
  return out;
}

/** Corba de recuperació: operativitat del port al llarg del temps. */
export function recoveryCurve(spans: Span[], zones: ZoneInfo[], limited: number, from: Date, to: Date) {
  const times = new Set([+from, +to]);
  for (const sp of spans) for (const t of [sp.from, sp.to]) if (t && +t > +from && +t < +to) times.add(+t);
  return [...times].sort((a, b) => a - b).map((t) => {
    const at = (id: string): Op => spans.filter((sp) => sp.zoneId === id && +sp.from <= t && (!sp.to || +sp.to > t)).sort((a, b) => +b.from - +a.from)[0]?.status ?? "operatiu";
    return { t: new Date(t).toISOString(), v: operability(zones, at, limited) };
  });
}

export const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Distància en metres entre dos punts [lon, lat]. */
export function distance(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, x = (b[0] - a[0]) * r * Math.cos(((a[1] + b[1]) / 2) * r), y = (b[1] - a[1]) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}