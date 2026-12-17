"use client";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { fmtDateTime, fmtHourDay, fmtTime, num } from "@/lib/format";
import { cx } from "./ui";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, set] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => set(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
const Tip = ({ x, w, children }: { x: number; w: number; children: ReactNode }) => (
  <div className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[.87rem] whitespace-nowrap shadow-lg" style={x > w / 2 ? { right: w - x + 10 } : { left: x + 10 }}>{children}</div>
);

/** Corba de recuperació: graons, perquè l'operativitat canvia de cop quan una zona s'atura o s'obre. */
export function RecoveryChart({ data, height = 170 }: { data: { t: string; v: number }[]; height?: number }) {
  const [ref, w] = useWidth();
  const [hx, setHx] = useState<number | null>(null);
  const L = 42, R = 12, T = 12, B = 24, iw = Math.max(1, w - L - R), ih = height - T - B;
  const t0 = +new Date(data[0]?.t ?? 0), t1 = Math.max(t0 + 1, +new Date(data.at(-1)?.t ?? 1));
  const min = Math.min(...data.map((d) => d.v), 100), lo = Math.max(0, Math.floor((min - 5) / 20) * 20);
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * iw, y = (v: number) => T + (1 - (v - lo) / (100 - lo)) * ih;
  const path = data.map((d, i) => (i ? `H${x(+new Date(d.t)).toFixed(1)}V${y(d.v).toFixed(1)}` : `M${x(t0)} ${y(d.v).toFixed(1)}`)).join("");
  const at = hx === null ? null : t0 + ((hx - L) / iw) * (t1 - t0);
  const cur = at === null ? null : [...data].reverse().find((d) => +new Date(d.t) <= at) ?? data[0];
  const ticks = [lo, (lo + 100) / 2, 100], days = t1 - t0 > 30 * 3600_000;
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && data.length > 0 && (
        <svg width={w} height={height} role="img" aria-label={`Operativitat del port: mínim ${num(min)} %, ara ${num(data.at(-1)!.v)} %`} onPointerMove={(e: PointerEvent<SVGSVGElement>) => setHx(Math.min(w - R, Math.max(L, e.nativeEvent.offsetX)))} onPointerLeave={() => setHx(null)}>
          {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="var(--grid)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11.500" fill="var(--muted)" className="tnum">{num(v)}%</text></g>)}
          <path d={`${path}V${y(lo)}H${L}Z`} fill="var(--series-1)" opacity=".1" /><path d={path} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" />
          <circle cx={x(t1)} cy={y(data.at(-1)!.v)} r="4.500" fill="var(--series-1)" stroke="var(--surface)" strokeWidth="2" />
          {[0, 0.5, 1].map((k) => { const t = t0 + (t1 - t0) * k; return <text key={k} x={x(t)} y={height - 6} fontSize="11.500" fill="var(--muted)" textAnchor={k === 0 ? "start" : k === 1 ? "end" : "middle"}>{days ? fmtDateTime(t) : fmtTime(t)}</text>; })}
          {hx !== null && cur && <><line x1={hx} x2={hx} y1={T} y2={T + ih} stroke="var(--muted)" /><circle cx={hx} cy={y(cur.v)} r="4.500" fill="var(--series-1)" stroke="var(--surface)" strokeWidth="2" /></>}
        </svg>
      )}
      {hx !== null && cur && <Tip x={hx} w={w}><b className="tnum font-semibold">{num(cur.v)} %</b> operatiu<br /><span className="text-muted">{fmtDateTime(at!)}</span></Tip>}
    </div>
  );
}

/** Previsió d'una variable amb el llindar que s'està a punt de superar. */
export function ForecastChart({ data, unit, limits, color, height = 132, digits = 0 }: { data: { t: string; v: number }[]; unit: string; limits: { label: string; v: number }[]; color: string; height?: number; digits?: number }) {
  const [ref, w] = useWidth();
  const [i, setI] = useState<number | null>(null);
  const L = 34, R = 10, T = 14, B = 22, iw = Math.max(1, w - L - R), ih = height - T - B;
  const peak = Math.max(...data.map((d) => d.v), 0);
  const line = limits.filter((l) => l.v <= peak * 1.35 || l === limits[0]).slice(-2);
  const top = Math.max(peak, ...line.map((l) => l.v)) * 1.12 || 1;
  const x = (k: number) => L + (k / Math.max(1, data.length - 1)) * iw, y = (v: number) => T + (1 - v / top) * ih;
  const d = data.map((p, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
  const pk = data.findIndex((p) => p.v === peak), cur = i === null ? null : data[i];
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`Màxim previst ${num(peak, digits)} ${unit}`} onPointerMove={(e) => setI(Math.min(data.length - 1, Math.max(0, Math.round(((e.nativeEvent.offsetX - L) / iw) * (data.length - 1)))))} onPointerLeave={() => setI(null)}>
          <line x1={L} x2={w - R} y1={y(0)} y2={y(0)} stroke="var(--grid)" /><text x={L - 6} y={y(0) + 4} textAnchor="end" fontSize="11.500" fill="var(--muted)">0</text>
          <path d={`${d}L${x(data.length - 1)} ${y(0)}L${L} ${y(0)}Z`} fill={color} opacity=".1" />
          {line.map((l) => <g key={l.label}><line x1={L} x2={w - R} y1={y(l.v)} y2={y(l.v)} stroke="var(--muted)" strokeWidth="1.500" strokeDasharray="6 4" /><text x={w - R} y={y(l.v) - 4} textAnchor="end" fontSize="11.500" fill="var(--muted)">{l.label} {num(l.v, 1)}</text></g>)}
          <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(pk)} cy={y(peak)} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />
          {data.map((p, k) => (k % (w < 420 ? 24 : 12) === 0 ? <text key={p.t} x={x(k)} y={height - 5} fontSize="11.500" fill="var(--muted)" textAnchor={k === 0 ? "start" : k > data.length - 4 ? "end" : "middle"}>{k === 0 ? "ara" : fmtHourDay(p.t)}</text> : null))}
          {i !== null && cur && <><line x1={x(i)} x2={x(i)} y1={T} y2={T + ih} stroke="var(--muted)" /><circle cx={x(i)} cy={y(cur.v)} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" /></>}
        </svg>
      )}
      {i !== null && cur && <Tip x={x(i)} w={w}><b className="tnum font-semibold">{num(cur.v, digits)} {unit}</b><br /><span className="text-muted">{fmtDateTime(cur.t)}</span></Tip>}
    </div>
  );
}

/** Barres horitzontals: HTML pla, llegible amb lector de pantalla i sense eixos que sobrin. */
export function Bars({ rows, format = (n) => num(n), color = "var(--series-1)", empty = "Encara no hi ha dades" }: { rows: { id: string; label: ReactNode; n: number; hint?: string; target?: number }[]; format?: (n: number) => string; color?: string; empty?: string }) {
  const max = Math.max(...rows.map((r) => Math.max(r.n, r.target ?? 0)), 1);
  if (!rows.length) return <p className="py-6 text-center text-muted">{empty}</p>;
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.id} title={r.hint} className="group grid grid-cols-[minmax(0,11.500rem)_minmax(0,1fr)] items-center gap-3 max-sm:grid-cols-1 max-sm:gap-1">
          <span className="min-w-0 leading-tight">{r.label}</span>
          <span className="flex items-center gap-2"><span className="relative h-4 flex-1"><i className="absolute inset-y-0 left-0 rounded-r-[4px] group-hover:brightness-110" style={{ width: `${Math.max(0.6, (r.n / max) * 100)}%`, background: color }} />{r.target !== undefined && <i aria-hidden className="absolute -inset-y-1 border-l-2 border-dashed border-muted" style={{ left: `${(r.target / max) * 100}%` }} />}</span><b className="tnum min-w-16 text-right font-semibold whitespace-nowrap">{format(r.n)}</b></span>
        </li>
      ))}
    </ul>
  );
}
export const Figure = ({ value, label, note, tone }: { value: ReactNode; label: string; note?: ReactNode; tone?: "stop" | "ok" }) => (
  <div className="min-w-0"><p className="text-muted">{label}</p><p className={cx("figure mt-1.5 text-[2rem]", tone === "stop" && "text-stop", tone === "ok" && "text-ok")}>{value}</p>{note && <p className="mt-1.5 text-[.87rem] text-muted">{note}</p>}</div>
);