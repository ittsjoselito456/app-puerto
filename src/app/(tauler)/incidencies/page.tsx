"use client";
import { Search, Users } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useMemo, useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { Deadline, isLate } from "@/components/deadline";
import { ImpactIcon } from "@/components/icons";
import { Empty, Loading, PriorityBadge, StatusBadge, cx } from "@/components/ui";
import { useApi } from "@/lib/client";
import { AREAS, IMPACTS, IMPACT_IDS, type StatusId } from "@/lib/domain";
import { plural, since } from "@/lib/format";
import type { Incident } from "@/lib/types";

const PortMap = dynamic(() => import("@/components/map"), { ssr: false });
const TABS: { id: string; label: string; match: (i: Incident<string>, now: number) => boolean }[] = [
  { id: "obertes", label: "Obertes", match: (i) => ["nova", "validada", "en_curs"].includes(i.status) },
  { id: "nova", label: "Sense assignar", match: (i) => i.status === "nova" },
  { id: "tard", label: "Fora de termini", match: (i, now) => isLate(i, now) },
  { id: "resolta", label: "Per tancar", match: (i) => i.status === "resolta" },
  { id: "arxiu", label: "Arxiu", match: (i) => (["tancada", "descartada"] as StatusId[]).includes(i.status) },
];

function List() {
  const { zones, orgs, zone, org, now } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = useState(sp.get("vista") ?? "obertes");
  const [q, setQ] = useState("");
  const [zoneId, setZone] = useState(sp.get("zona") ?? "");
  const [impact, setImpact] = useState(sp.get("impacte") ?? "");
  const [orgId, setOrg] = useState("");
  const dq = useDeferredValue(q.trim());
  const { data } = useApi<Incident<string>[]>(`/api/incidents${dq ? `?q=${encodeURIComponent(dq)}` : ""}`);
  const base = useMemo(() => (data ?? []).filter((i) => (!zoneId || i.zoneId === zoneId) && (!impact || i.impact === impact) && (!orgId || i.orgId === orgId)), [data, zoneId, impact, orgId]);
  const cur = TABS.find((t) => t.id === tab) ?? TABS[0];
  const rows = useMemo(() => base.filter((i) => cur.match(i, now)).sort((a, b) => (tab === "arxiu"
    ? +new Date(b.createdAt) - +new Date(a.createdAt)
    : Number(isLate(b, now)) - Number(isLate(a, now)) || b.score - a.score)), [base, cur, now, tab]);
  const pins = useMemo(() => rows.slice(0, 200).map((i) => ({ id: i._id, lat: i.loc.coordinates[1], lon: i.loc.coordinates[0], priority: i.priority, status: i.status, title: i.title })), [rows]);

  return (
    <>
      <PageTitle title="Incidències" sub="Tots els avisos del recinte i de Port-Ciutat, vinguin del canal que vinguin." />
      <div role="tablist" aria-label="Vista" className="mb-3 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => {
          const n = base.filter((i) => t.match(i, now)).length;
          return (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cx("min-h-11 border-b-[3px] px-3.5 font-semibold whitespace-nowrap", tab === t.id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}>
              {t.label}<span className={cx("tnum ml-1.5", t.id === "tard" && n ? "text-stop" : "text-muted")}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-4 grid grid-cols-3 gap-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        <label className="relative max-lg:col-span-3">
          <span className="sr-only">Cerca</span>
          <Search size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="field !pl-9" placeholder="Cerca per text, codi o codi de seguiment" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select aria-label="Zona" className="field" value={zoneId} onChange={(e) => setZone(e.target.value)}>
          <option value="">Zona: totes</option>
          {(["port", "ciutat"] as const).map((a) => <optgroup key={a} label={AREAS[a]}>{zones.filter((z) => z.area === a).map((z) => <option key={z._id} value={z._id}>{z.name}</option>)}</optgroup>)}
        </select>
        <select aria-label="Tipus" className="field" value={impact} onChange={(e) => setImpact(e.target.value)}>
          <option value="">Tipus: tots</option>
          {IMPACT_IDS.map((i) => <option key={i} value={i}>{IMPACTS[i].label}</option>)}
        </select>
        <select aria-label="Equip" className="field" value={orgId} onChange={(e) => setOrg(e.target.value)}>
          <option value="">Equip: tots</option>
          {orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
        </select>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(340px,1fr)]">
        <div className="card overflow-hidden">
          {!data ? <Loading rows={6} /> : !rows.length ? (
            <Empty icon={<Search size={28} />} title="No hi ha cap incidència aquí">{zoneId || impact || orgId || q ? "Prova de treure algun filtre." : "Quan n'hi hagi, sortiran ordenades per prioritat."}</Empty>
          ) : (
            <ul>
              {rows.slice(0, 200).map((i) => (
                <li key={i._id} className="border-b border-line last:border-0">
                  <Link href={`/incidencies/${i._id}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-sunken md:grid-cols-[auto_minmax(0,1fr)_11rem_7rem]">
                    <PriorityBadge p={i.priority} />
                    <span className="min-w-0">
                      <span className="flex items-start gap-2 leading-snug font-semibold"><ImpactIcon id={i.impact} size={17} className="mt-0.5 shrink-0 text-muted" />{i.title}</span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-[.87rem] text-muted">
                        <span className="tnum">{i._id}</span><span>{zone(i.zoneId)?.name}</span><span>{since(i.createdAt, now)}</span>
                        {i.confirmations > 0 && <span className="inline-flex items-center gap-1" title="Persones que també ho han vist"><Users size={14} aria-hidden />+{i.confirmations}</span>}
                        {i.review && <span className="rounded bg-warn-soft px-1.5 font-semibold text-warn" title="El pare no ho ha pogut decidir sol">Per revisar</span>}
                      </span>
                    </span>
                    <span className="col-start-2 grid gap-0.5 text-[.93rem] md:col-start-3">
                      <span className="truncate">{i.orgId ? org(i.orgId)?.name : <span className="font-semibold text-accent">Sense assignar</span>}</span>
                      <Deadline i={i} className="text-[.87rem]" />
                    </span>
                    <span className="col-start-2 md:col-start-4 md:justify-self-end"><StatusBadge s={i.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card sticky top-20 hidden overflow-hidden xl:block">
          <PortMap label="Mapa de les incidències filtrades" className="h-[34rem]" pins={pins} onPin={(id) => router.push(`/incidencies/${id}`)} />
          <p className="border-t border-line px-4 py-2.5 text-[.93rem] text-muted">{plural(rows.length, "incidència", "incidències")} en aquesta vista</p>
        </div>
      </div>
    </>
  );
}
export default function Page() {
  return <Suspense><List /></Suspense>;
}
