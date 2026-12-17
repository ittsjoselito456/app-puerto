"use client";
import { Phone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client";
import { APP_NAME, type ImpactId } from "@/lib/domain";
import { LANGS, TEXTS, type Lang, type PublicTexts } from "@/lib/i18n";
import { SILUETA } from "@/lib/silueta";
import { Logo } from "./icons";
import { cx } from "./ui";

const read = <T,>(k: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "null") ?? fallback; } catch { return fallback; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export function useLang() {
  const [lang, set] = useState<Lang>("ca");
  useEffect(() => {
    const saved = read<string | null>("embat-llengua", null), nav = navigator.language.slice(0, 2);
    const l = saved ?? (nav === "es" || nav === "en" ? nav : "ca");
    set(l in LANGS ? (l as Lang) : "ca");
  }, []);
  return { lang, t: TEXTS[lang], setLang: (l: Lang) => { set(l); write("embat-llengua", l); } };
}

/** Marc de la part pública: pensat per al mòbil, amb una mà i sota la pluja. */
export function PublicShell({ lang, setLang, t, children, hero }: { lang: Lang; setLang: (l: Lang) => void; t: PublicTexts; children: ReactNode; hero?: ReactNode }) {
  return (
    <div lang={lang} className="min-h-dvh">
      <header className="relative isolate overflow-hidden bg-[#1b2c74] text-white">
        <svg viewBox={`0 0 ${SILUETA.w} ${SILUETA.h}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-10 h-full w-full opacity-80" aria-hidden><path d={SILUETA.terra} fill="#2d429b" /><path d={SILUETA.molls} fill="#3d54b2" /></svg>
        <div className="mx-auto max-w-xl px-4 pt-3.5 pb-4">
          <div className="flex items-center justify-between gap-3">
            <Link href="/avisa" className="flex items-center gap-2.5"><Logo size={30} /><span className="text-[1.25rem] font-bold [font-stretch:112%]">{APP_NAME}</span></Link>
            <div role="group" aria-label="Llengua · Idioma · Language" className="flex rounded-lg bg-black/25 p-0.5">{(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} type="button" lang={l} aria-label={LANGS[l]} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-9 min-w-10 rounded-md px-2 font-semibold uppercase", l === lang ? "bg-white text-[#1b2c74]" : "text-white")}>{l}</button>)}</div>
          </div>
          {hero}
        </div>
      </header>
      <a href="tel:112" className="flex min-h-12 items-center justify-center gap-2.5 bg-[#a51d1d] px-4 py-2 text-center font-semibold text-white"><Phone size={18} className="shrink-0" aria-hidden /><span className="text-balance">{t.danger112}</span></a>
      <main className="mx-auto grid max-w-xl gap-5 px-4 pt-5 pb-28">{children}</main>
    </div>
  );
}

// ---------------------------------------------------------------- Avisos del mòbil
export interface MyReport { token: string; impact: ImpactId; at: string }
export const myReports = () => read<MyReport[]>("embat-avisos", []);
export const remember = (r: MyReport) => write("embat-avisos", [r, ...myReports().filter((x) => x.token !== r.token)].slice(0, 10));

/** Cua sense connexió: en un temporal la cobertura falla, i l'avís no s'ha de perdre. */
export interface Queued { id: string; at: string; data: { impact: ImpactId } & Record<string, unknown>; via: string; photos: string[] }
const KEY = "embat-cua";
export const queued = () => read<Queued[]>(KEY, []);
export function enqueue(q: Queued) { return write(KEY, [...queued(), q]) || write(KEY, [...queued(), { ...q, photos: [] }]); }

export const toDataUrl = (f: File) => new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(r.error); r.readAsDataURL(f); });
function toFile(dataUrl: string, n: number) {
  const [head, b64] = dataUrl.split(","); const bin = atob(b64);
  return new File([Uint8Array.from(bin, (c) => c.charCodeAt(0))], `foto-${n + 1}.jpg`, { type: head.slice(5, head.indexOf(";")) });
}
export async function sendReport(q: Queued) {
  const f = new FormData();
  f.set("data", JSON.stringify(q.data)); f.set("via", q.via); f.set("web", "");
  q.photos.forEach((p, i) => f.append("photos", toFile(p, i)));
  const { token } = await api<{ token: string }>("/api/public/report", { form: f });
  remember({ token, impact: q.data.impact, at: q.at });
  return token;
}

let flushing = false;
/** Envia el que quedi pendent quan torna la connexió. */
export function useQueue(onSent?: (id: string, token: string) => void) {
  const [n, setN] = useState(0);
  const flush = useCallback(async () => {
    if (flushing) return;
    flushing = true;
    try {
      for (const q of queued()) {
        try { const token = await sendReport(q); write(KEY, queued().filter((x) => x.id !== q.id)); onSent?.(q.id, token); }
        catch (e) {
          // Sense xarxa, saturat o error del servidor: es torna a provar. Si l'avís no és vàlid, no té sentit insistir.
          if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) write(KEY, queued().filter((x) => x.id !== q.id)); else break;
        }
      }
    } finally { flushing = false; setN(queued().length); }
  }, [onSent]);
  useEffect(() => {
    setN(queued().length); flush();
    const t = setInterval(() => { if (queued().length) flush(); }, 15_000);
    window.addEventListener("online", flush);
    return () => { clearInterval(t); window.removeEventListener("online", flush); };
  }, [flush]);
  return { pending: n, flush, refresh: () => setN(queued().length) };
}
