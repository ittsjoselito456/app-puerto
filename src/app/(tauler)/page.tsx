"use client";
import { ArrowRight, CircleCheck, RadioTower } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { useApp } from "@/components/app";
import { Figure, RecoveryChart } from "@/components/charts";
import { Deadline, isLate, nextFor } from "@/components/deadline";
import { ImpactIcon, PhenomenonIcon } from "@/components/icons";
import { Empty, LevelBadge, Loading, PriorityBadge, Section, cx } from "@/components/ui";
import { WeatherPanel } from "@/components/weather";
import { ZoneDialog, ZoneList } from "@/components/zones";
import { useApi } from "@/lib/client";
import { PHENOMENA } from "@/lib/domain";
import { duration, eur, fmtTime, num, plural } from "@/lib/format";
import type { Incident, PredictiveAlert } from "@/lib/types";

const PortMap = dynamic(() => import("@/components/map"), { ssr: false, loading: () => <div className="h-full animate-pulse bg-sunken" /> });
interface Overview { operability: number; lowest: number | null; open: number; p1: number; unassigned: number; late: number; toClose: number; cost: number | null; costHours: number; curve: { t: string; v: number }[]; incidents: Incident<string>[]; alerts: PredictiveAlert<string>[] }

export default function Situacio() {
  const { zones, activeEvent, now, zone, org, user } = useApp();
  const { data } = useApi<Overview>("/api/overview");
  const router = useRouter();
  const [zoneId, setZone] = useState<string | null>(null), [hover, setHover] = useState<string | null>(null);
  const pins = useMemo(() => (data?.incidents ?? []).map((i) => ({ id: i._id, lat: i.loc.coordinates[1], lon: i.loc.coordinates[0], priority: i.priority, status: i.status, title: i.title })), [data]);
  const team = user.role === "operatiu" || user.role === "extern"; // els equips veuen primer el que és seu
  const queue = useMemo(() => [...(data?.incidents ?? [])].sort((a, b) => Number(a.status === "resolta") - Number(b.status === "resolta") || (team ? Number(b.orgId === user.orgId) - Number(a.orgId === user.orgId) : 0) || Number(isLate(b, now)) - Number(isLate(a, now)) || b.score - a.score), [data, now, team, user.orgId]);
  const openPin = useCallback((id: string) => router.push(`/incidencies/${id}`), [router]);
  if (!data) return <Loading rows={7} />;
  const stopped = zones.filter((z) => z.status === "aturat").length, limited = zones.filter((z) => z.status === "limitat").length;
  const sub = stopped + limited ? [stopped && plural(stopped, "zona aturada", "zones aturades"), limited && plural(limited, "zona limitada", "zones limitades")].filter(Boolean).join(" i ") : "Totes les zones funcionen amb normalitat";
  return (
    <div className="grid gap-4">
      <section className="card grid items-center gap-x-8 gap-y-5 p-5 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div><h1 className="text-[1.1rem]">El port funciona al</h1><p className={cx("figure mt-1 text-[4.300rem]", data.operability < 70 && "text-stop")}>{num(data.operability)} %</p><p className="mt-2 text-muted">{sub}</p></div>
        <div className="min-w-0">{activeEvent && data.curve.length > 1 ? <><p className="mb-1 font-semibold">Operativitat des de l'inici de l'episodi</p><RecoveryChart data={data.curve} height={132} /></> : <p className="flex items-center gap-2 text-muted"><CircleCheck className="text-ok" />Cap episodi climàtic obert.</p>}</div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4 lg:grid-cols-2">
          <Figure label="Incidències obertes" value={data.open} note={data.p1 ? plural(data.p1, "immediata", "immediates") : "Cap d'immediata"} />
          <Figure label="Sense assignar" value={data.unassigned} tone={data.unassigned ? "stop" : "ok"} note={data.unassigned ? "Cal comprovar-les" : "Tot assignat"} />
          <Figure label="Fora de termini" value={data.late} tone={data.late ? "stop" : "ok"} note={data.late ? "Revisa-les primer" : "Tot a temps"} />
          {data.cost != null ? <Figure label="Cost d'inactivitat" value={eur(data.cost)} note={activeEvent ? "Estimat, aquest episodi" : "Estimat, últimes 24 h"} /> : <Figure label="Per tancar" value={data.toClose} note="Resoltes, falta comprovar" />}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.700fr)_minmax(340px,1fr)]">
        <section className="card relative min-h-[26rem] overflow-hidden xl:min-h-[35rem]"><h2 className="sr-only">Mapa del port</h2><PortMap label="Mapa del port amb incidències i zones" className="absolute inset-0 h-full" pins={pins} zones={zones} selected={hover} onPin={openPin} onZone={setZone} /></section>
        <Section title="Què cal fer ara" pad={false} aside={<Link href="/incidencies" className="font-semibold text-brand underline underline-offset-3">Veure-les totes</Link>}>
          {queue.length ? (
            <ol className="max-h-[32rem] overflow-y-auto border-t border-line">
              {queue.slice(0, 12).map((i) => (
                <li key={i._id} className="border-b border-line last:border-0" onMouseEnter={() => setHover(i._id)} onMouseLeave={() => setHover(null)}>
                  <Link href={`/incidencies/${i._id}`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-4 py-3 hover:bg-sunken">
                    <span className="pt-0.5"><PriorityBadge p={i.priority} /></span>
                    <span className="min-w-0"><span className="flex items-start gap-2 leading-snug font-semibold"><ImpactIcon id={i.impact} size={17} className="mt-0.5 shrink-0 text-muted" />{i.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[.87rem] text-muted"><span>{i.orgId ? org(i.orgId)?.short : zone(i.zoneId)?.name}</span><Deadline i={i} /><span className="ml-auto inline-flex items-center gap-1 font-semibold text-brand">{nextFor(i, user)}<ArrowRight size={14} aria-hidden /></span></span></span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : <Empty icon={<CircleCheck size={32} className="text-ok" />} title="No hi ha res pendent">{user.role === "extern" ? "Quan el port us assigni una incidència, la veureu aquí." : "Quan entri un avís nou, sortirà aquí."}</Empty>}
        </Section>
      </div>

      {data.alerts?.length > 0 && (
        <Section title="Alertes dels sensors LoRa" aside={<Link href="/alertes" className="font-semibold text-brand underline underline-offset-3">Totes</Link>}>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {data.alerts.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-line px-3 py-2">
                <LevelBadge l={a.level} /><span className="inline-flex items-center gap-1.5 font-semibold"><PhenomenonIcon id={a.phenomenon} size={16} />{zone(a.zoneId)?.name}</span>
                <span className="w-full text-[.87rem] text-muted"><RadioTower size={13} className="mr-1 inline" aria-hidden />{PHENOMENA[a.phenomenon].label}: pic de {num(a.peak.value, 1)} {a.peak.unit} a les {fmtTime(a.peak.at)} · {a.status === "confirmada" ? `confirmada (${a.impactIds.length})` : "esperant impactes"}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.700fr)_minmax(340px,1fr)]"><WeatherPanel /><ZoneList onPick={setZone} /></div>
      {data.cost != null && data.costHours > 0 && <p className="text-[.87rem] text-muted">Cost estimat a partir de {duration(data.costHours * 60)} d'afectació sumades entre zones i el cost per hora de cada una, que s'ajusta a Configuració.</p>}
      {zoneId && <ZoneDialog key={zoneId} id={zoneId} onClose={() => setZone(null)} />}
    </div>
  );
}