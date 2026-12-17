"use client";
import {
  Bell, ChartColumn, ClipboardList, CloudLightning, Inbox, LogOut, Map as MapIcon, Menu, Moon, Phone, Plus, RadioTower, Settings as Cog, Sun, TriangleAlert, WifiOff, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSWRConfig } from "swr";
import { api, setRefresh, useApi } from "@/lib/client";
import { APP_NAME, PHASES, ROLES, can, type Permission } from "@/lib/domain";
import { duration } from "@/lib/format";
import type { Bootstrap, Org, Zone } from "@/lib/types";
import { PhenomenonIcon, Logo } from "./icons";
import { NewIncidentDialog } from "./incident-forms";
import { NoticesPanel } from "./notices";
import { Button, LevelBadge, Loading, cx, useToast } from "./ui";

interface Ctx extends Bootstrap {
  zone: (id: string | null | undefined) => Zone<string> | undefined;
  org: (id: string | null | undefined) => Org | undefined;
  can: (p: Permission) => boolean;
  now: number;
  newIncident: (preset?: { lat: number; lon: number }) => void;
}
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

const NAV: { href: string; label: string; short: string; icon: LucideIcon; count?: keyof Bootstrap["counts"]; hide?: (b: Bootstrap) => boolean }[] = [
  { href: "/", label: "Situació", short: "Situació", icon: MapIcon },
  { href: "/incidencies", label: "Incidències", short: "Incidències", icon: TriangleAlert, count: "noves" },
  { href: "/episodis", label: "Episodis climàtics", short: "Episodis", icon: CloudLightning },
  { href: "/ordres", label: "Ordres de treball", short: "Ordres", icon: ClipboardList, count: "ordres" },
  { href: "/safata", label: "Safata d'IA", short: "Safata", icon: Inbox, count: "safata", hide: (b) => !can(b.user.role, "gestiona") },
  { href: "/trucades", label: "Trucades en directe", short: "Trucades", icon: Phone, count: "trucades", hide: (b) => !can(b.user.role, "gestiona") },
  { href: "/alertes", label: "Alertes i sensors", short: "Alertes", icon: RadioTower, count: "alertes", hide: (b) => b.user.role === "extern" },
  { href: "/analisi", label: "Anàlisi", short: "Anàlisi", icon: ChartColumn, hide: (b) => b.user.role === "extern" },
  { href: "/configuracio", label: "Configuració", short: "Configuració", icon: Cog, hide: (b) => !can(b.user.role, "configura") },
];

/** Rellotge compartit: els terminis es mouen sols, sense tornar a carregar. */
function useNow() {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), 20_000); return () => clearInterval(t); }, []);
  return now;
}

/** Connexió en directe amb el servidor. Quan alguna cosa canvia, es refresquen totes les dades visibles. */
function useLive(onNew: (topic: string) => void, enabled: boolean) {
  const { mutate } = useSWRConfig();
  const [live, setLive] = useState(true);
  const cb = useRef(onNew);
  useEffect(() => { cb.current = onNew; });
  useEffect(() => {
    if (!enabled) return; // sense SSE (Vercel): les dades es consulten cada pocs segons
    const es = new EventSource("/api/stream");
    let t: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => void mutate((k) => typeof k === "string" && k.startsWith("/api/")), 250); };
    let lost = false;
    es.onopen = () => { setLive(true); if (lost) refresh(); lost = false; };
    es.onerror = () => { lost = true; setLive(false); };
    es.onmessage = (e) => { const c = JSON.parse(e.data) as { topic: string; nova?: boolean }; if (c.nova) cb.current(c.topic); refresh(); };
    return () => { clearTimeout(t); es.close(); };
  }, [mutate, enabled]);
  return live;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data, error } = useApi<Bootstrap>("/api/bootstrap");
  const toast = useToast();
  const now = useNow();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);
  const [creating, setCreating] = useState<{ lat?: number; lon?: number } | null>(null);
  const manages = !!data && can(data.user.role, "gestiona");
  const sse = !!data && data.realtime !== "polling";
  if (data?.realtime === "polling") setRefresh(8000);
  const live = useLive(useCallback((topic: string) => {
    if (!manages) return; // els equips només reben el que se'ls assigna
    if (topic === "incidencies") toast("Ha entrat un avís nou");
    if (topic === "safata") toast("Nou informe a la safata d'IA");
    if (topic === "alertes") toast("Nova alerta dels sensors");
    if (topic === "trucades") toast("Està entrant una trucada");
  }, [toast, manages]), sse);
  const seen = useRef<number | null>(null), unread = data?.counts.avisos;
  useEffect(() => { if (unread == null) return; if (seen.current !== null && unread > seen.current) toast("Tens un avís intern per confirmar"); seen.current = unread; }, [unread, toast]);
  // Sense SSE, l'avís d'una trucada que entra surt quan es refresca el comptador
  const ringing = data?.counts.trucades, seenCalls = useRef<number | null>(null);
  useEffect(() => { if (ringing == null || sse) return; if (manages && seenCalls.current !== null && ringing > seenCalls.current) toast("Està entrant una trucada"); seenCalls.current = ringing; }, [ringing, sse, manages, toast]);
  useEffect(() => { setMenu(false); setBell(false); }, [path]);

  const ctx = useMemo<Ctx | null>(() => data ? {
    ...data, now, can: (p) => can(data.user.role, p),
    zone: (id) => data.zones.find((z) => z._id === id), org: (id) => data.orgs.find((o) => o._id === id),
    newIncident: (preset) => setCreating(preset ?? {}),
  } : null, [data, now]);

  if (!ctx) return error && error.status !== 401
    ? <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="grid gap-2"><h1 className="text-2xl">No es pot connectar amb el servidor</h1><p className="text-muted">{error.message} Ho tornarem a provar d'aquí a uns segons.</p></div></main>
    : <main className="mx-auto max-w-3xl p-10"><Loading rows={6} /></main>;

  const nav = NAV.filter((n) => !n.hide?.(ctx));
  const isOn = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const ev = ctx.activeEvent;
  return (
    <AppCtx.Provider value={ctx}>
      <div className="lg:grid lg:min-h-dvh lg:grid-cols-[236px_minmax(0,1fr)]">
        <aside className={cx("no-print z-[1500] flex-col bg-side text-side-ink lg:sticky lg:top-0 lg:flex lg:h-dvh", menu ? "fixed inset-0 flex" : "hidden")}>
          <div className="flex items-center gap-3 px-5 pt-5 pb-6"><Logo /><span className="text-[1.45rem] font-bold tracking-tight [font-stretch:112%]">{APP_NAME}</span>
            <button type="button" onClick={() => setMenu(false)} aria-label="Tanca el menú" className="ml-auto grid size-10 place-items-center lg:hidden"><X /></button></div>
          <nav aria-label="Seccions" className="grid gap-1 px-3">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined} className={cx("flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium", isOn(n.href) ? "bg-side-active text-side-ink" : "text-side-muted hover:bg-side-active/55 hover:text-side-ink")}>
                <n.icon size={19} aria-hidden />{n.label}
                {!!n.count && ctx.counts[n.count] > 0 && <span className={cx("tnum ml-auto grid min-w-6 place-items-center rounded-full px-1.5 text-[.8rem] font-bold", n.count === "noves" ? "bg-accent text-white" : "bg-side-active text-side-ink")}>{ctx.counts[n.count]}</span>}
              </Link>
            ))}
          </nav>
          <div className="mt-auto grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
            <Link href="/avisa" target="_blank" className="rounded-lg border border-side-active px-3 py-2.5 text-[.93rem] text-side-muted hover:text-side-ink">Formulari públic<span className="block font-semibold text-side-ink">Avisa el port</span></Link>
            <UserBox user={ctx.user} org={ctx.org(ctx.user.orgId)?.short ?? ""} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-col pb-20 lg:pb-0">
          {ev && (
            <Link href={`/episodis/${ev._id}`} className={cx("no-print flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 font-medium text-white lg:px-7", ev.phase === "emergencia" ? "bg-[#b93a10]" : ev.phase === "vigilancia" ? "bg-[#7a5200]" : "bg-[#0a6b30]")}>
              <PhenomenonIcon id={ev.phenomenon} size={20} /><b className="font-bold">{ev.name}</b><LevelBadge l={ev.level} /><span>{PHASES[ev.phase].label} des de fa {duration((now - +new Date(ev.phases.at(-1)?.at ?? ev.start)) / 60_000)}</span><span className="ml-auto hidden underline underline-offset-3 sm:inline">Obre l'episodi</span>
            </Link>
          )}
          <header className="no-print sticky top-0 z-[1100] flex items-center gap-2 border-b border-line bg-bg/95 px-4 py-2.5 backdrop-blur-sm lg:px-7">
            <button type="button" onClick={() => setMenu(true)} aria-label="Obre el menú" className="grid size-10 place-items-center rounded-lg hover:bg-sunken lg:hidden"><Menu /></button>
            <Logo size={28} /><span className="mr-auto text-[.93rem] text-muted"><b className="font-semibold text-ink">Port de Tarragona</b>{ctx.demo && <span className="hidden sm:inline"> · Dades de demostració</span>}</span>
            {!live && <span role="status" className="inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-1 text-[.87rem] font-semibold text-warn"><WifiOff size={15} />Reconnectant</span>}
            <button type="button" onClick={() => setBell(true)} aria-label={`Avisos interns${ctx.counts.avisos ? `: ${ctx.counts.avisos} per confirmar` : ""}`} className="relative grid size-10 place-items-center rounded-lg hover:bg-sunken"><Bell size={20} />{ctx.counts.avisos > 0 && <span className="tnum absolute top-0.5 right-0 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[.73rem] font-bold text-white">{ctx.counts.avisos}</span>}</button>
            {ctx.can("actualitza") && <Button variant="primary" onClick={() => setCreating({})}><Plus size={18} aria-hidden /><span className="sm:hidden">Nova</span><span className="hidden sm:inline">Nova incidència</span></Button>}
          </header>
          <main className="mx-auto w-full max-w-[1560px] min-w-0 flex-1 px-4 py-5 lg:px-7 lg:py-6">{children}</main>
        </div>

        <nav aria-label="Seccions principals" className="no-print fixed inset-x-0 bottom-0 z-[1200] grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
          {nav.slice(0, 4).map((n) => (
            <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined} className={cx("relative grid min-h-15 content-center justify-items-center gap-0.5 text-[.8rem] font-semibold", isOn(n.href) ? "text-brand" : "text-muted")}><n.icon size={21} aria-hidden />{n.short}
              {n.count === "noves" && ctx.counts.noves > 0 && <span className="tnum absolute top-1 left-1/2 ml-2 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[.73rem] font-bold text-white">{ctx.counts.noves}</span>}</Link>
          ))}
        </nav>
      </div>
      <NoticesPanel open={bell} onClose={() => setBell(false)} />
      {creating && <NewIncidentDialog preset={creating} onClose={() => setCreating(null)} />}
    </AppCtx.Provider>
  );
}

function UserBox({ user, org }: { user: Bootstrap["user"]; org: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const flip = () => { const t = dark ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("embat-tema", t); } catch { /* sense emmagatzematge */ } setDark(!dark); };
  return (
    <div className="flex items-center gap-1 border-t border-side-active pt-3">
      <div className="mr-auto min-w-0"><p className="truncate font-semibold">{user.name}</p><p className="truncate text-[.87rem] text-side-muted">{ROLES[user.role].label} · {org}</p></div>
      <button type="button" onClick={flip} aria-label={dark ? "Passa al mode clar" : "Passa al mode fosc"} className="grid size-9 place-items-center rounded-lg text-side-muted hover:bg-side-active hover:text-side-ink">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
      <button type="button" aria-label="Surt" onClick={async () => { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); location.href = "/entra"; }} className="grid size-9 place-items-center rounded-lg text-side-muted hover:bg-side-active hover:text-side-ink"><LogOut size={18} /></button>
    </div>
  );
}
export const PageTitle = ({ title, children, sub }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h1 className="text-[1.85rem]">{title}</h1>{sub && <p className="mt-1 text-muted">{sub}</p>}</div>{children && <div className="no-print flex flex-wrap gap-2">{children}</div>}</div>
);