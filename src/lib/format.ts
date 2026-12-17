const TZ = "Europe/Madrid";
type D = string | number | Date;
export const fmtTime = (d: D) => new Date(d).toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
export const fmtDay = (d: D) => new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "short", timeZone: TZ });
export const fmtDate = (d: D) => new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
/** Per als eixos: «dv. 13 h» */
export const fmtHourDay = (d: D) => `${new Date(d).toLocaleDateString("ca-ES", { weekday: "short", timeZone: TZ })} ${Number(new Date(d).toLocaleTimeString("ca-ES", { hour: "2-digit", timeZone: TZ }).slice(0, 2))} h`;
const key = (d: D) => new Date(d).toLocaleDateString("sv-SE", { timeZone: TZ });
export const fmtDateTime = (d: D) => (key(d) === key(Date.now()) ? `avui, ${fmtTime(d)}` : `${fmtDay(d)}, ${fmtTime(d)}`);

/** Durada curta i llegible: 45 min · 3 h 20 min · 2 dies */
export function duration(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 10) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  if (h < 48) return `${Math.round(m / 60)} h`;
  return `${Math.round(h / 24)} dies`;
}
export const since = (d: D, now = Date.now()) => { const m = (now - +new Date(d)) / 60_000; return m < 1 ? "ara mateix" : `fa ${duration(m)}`; };
export const eur = (n: number) => n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const num = (n: number, digits = 0) => n.toLocaleString("ca-ES", { maximumFractionDigits: digits });
export const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const DIRS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
export const windDir = (deg: number) => DIRS[Math.round(deg / 45) % 8];
export const fileSize = (b: number) => (b > 1e6 ? `${num(b / 1e6, 1)} MB` : `${num(Math.max(1, b / 1e3))} kB`);

/** Accepta «1.200,50» i «1200.5». Buit és null; text que no és un número és NaN. */
export function parseNumber(v: string) {
  const t = v.trim();
  if (!t) return null;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
}
