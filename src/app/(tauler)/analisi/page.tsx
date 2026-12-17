"use client";
import { Download, Repeat2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { Bars, Figure } from "@/components/charts";
import { ImpactIcon, PhenomenonIcon } from "@/components/icons";
import { Empty, Loading, PriorityBadge, Section } from "@/components/ui";
import { useApi } from "@/lib/client";
import { CHANNELS, IMPACTS, PHENOMENA, PRIORITIES, REPORTERS, type ChannelId, type ImpactId, type PhaseId, type PhenomenonId, type PriorityId, type ReporterId } from "@/lib/domain";
import { duration, eur, fmtDay, num, plural } from "@/lib/format";

type Count = { id: string; n: number };
interface Analytics {
  year: number; total: number; events: number; cost: number; damages: number; works: number; downtime: { cost: number; hours: number; byZone: Record<string, { cost: number; hours: number }> };
  medianAck: number | null; medianResolve: number | null; slaPct: number | null; resolved: number;
  byPhenomenon: Count[]; byZone: Count[]; byImpact: Count[]; byChannel: Count[]; byReporter: Count[];
  byPriority: { id: PriorityId; n: number; target: number; median: number | null }[];
  repeats: { zoneId: string; impact: ImpactId; n: number; events: number; cost: number }[];
  perEvent: { _id: string; name: string; phenomenon: PhenomenonId; phase: PhaseId; start: string; count: number; total: number; downtime: number; lowest: number; durationH: number }[];
  ia: { alerts: { total: number; confirmed: number; discarded: number; active: number; pct: number | null }; pareAuto: number; sacReviewed: number; autoMerges: number; climatePct: number | null };
}

export default function Analisi() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { zone } = useApp();
  const { data: a, error } = useApi<Analytics>(`/api/analytics?year=${year}`);
  if (error?.status === 403) return <Empty title="Aquesta pantalla és per al personal del port" />;
  if (!a) return <Loading rows={7} />;
  const top = a.repeats[0];
  return (
    <div className="grid gap-4">
      <PageTitle title="Anàlisi" sub="Què passa, on es repeteix i què costa. Per decidir on cal invertir abans del proper temporal.">
        <select aria-label="Any" className="field !w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[0, 1, 2, 3].map((k) => <option key={k} value={thisYear - k}>{thisYear - k}</option>)}</select>
        <a href={`/api/export/pde?year=${year}`} download className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 font-semibold text-surface hover:brightness-110"><Download size={17} />Excel de Puertos del Estado</a>
      </PageTitle>

      {!a.total ? <div className="card"><Empty title={`No hi ha incidències registrades el ${year}`} /></div> : <>
        <section className="card grid gap-x-10 gap-y-6 p-5 lg:grid-cols-[auto_minmax(0,1fr)]">
          <div><p className="text-muted">Cost climàtic estimat el {a.year}</p><p className="figure mt-1.5 text-[4rem]">{eur(a.cost)}</p><p className="mt-2.5 text-muted">{eur(a.downtime.cost)} per activitat aturada, {eur(a.damages)} en danys i {eur(a.works)} en reparacions</p></div>
          <div className="grid grid-cols-2 items-end gap-5 sm:grid-cols-4">
            <Figure label="Incidències" value={num(a.total)} note={plural(a.events, "episodi", "episodis")} />
            <Figure label="Temps fins a assignar" value={a.medianAck != null ? duration(a.medianAck) : "..."} note="Mediana" />
            <Figure label="Temps fins a resoldre" value={a.medianResolve != null ? duration(a.medianResolve) : "..."} note="Mediana" />
            <Figure label="Resoltes a temps" value={a.slaPct != null ? `${a.slaPct} %` : "..."} note={`De ${a.resolved} resoltes`} />
          </div>
        </section>

        {a.repeats.length > 0 && (
          <section className="card overflow-hidden">
            <header className="p-5 pb-4"><h2 className="flex items-center gap-2.5 text-[1.35rem]"><Repeat2 className="shrink-0 text-accent" aria-hidden />{top && `${zone(top.zoneId)?.name}: ${IMPACTS[top.impact].label.toLowerCase()} a ${top.events} episodis diferents`}</h2><p className="mt-1 text-muted">Punts on el mateix problema torna. Arreglar-los de manera definitiva evita incidències futures.</p></header>
            <ul className="border-t border-line">
              {a.repeats.map((r) => (
                <li key={r.zoneId + r.impact} className="border-b border-line last:border-0">
                  <Link href={`/incidencies?vista=arxiu&zona=${r.zoneId}&impacte=${r.impact}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3 hover:bg-sunken">
                    <span className="flex min-w-52 flex-1 items-center gap-2.5 font-semibold"><ImpactIcon id={r.impact} className="text-brand" />{zone(r.zoneId)?.name}: {IMPACTS[r.impact].label.toLowerCase()}</span>
                    <span>{plural(r.events, "episodi", "episodis")}</span><span className="text-muted">{plural(r.n, "incidència", "incidències")}</span><b className="tnum min-w-24 text-right font-semibold">{eur(r.cost)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Section title="Mòdul d'IA: com encerten la mare i el pare">
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            <Figure label="Encert de les alertes" value={a.ia.alerts.pct != null ? `${a.ia.alerts.pct} %` : "..."} note={`${a.ia.alerts.confirmed} confirmades de ${a.ia.alerts.confirmed + a.ia.alerts.discarded} decidides`} />
            <Figure label="Informes que ha decidit el pare" value={a.ia.pareAuto + a.ia.sacReviewed ? `${Math.round((a.ia.pareAuto / (a.ia.pareAuto + a.ia.sacReviewed)) * 100)} %` : "..."} note={`${a.ia.sacReviewed} els ha revisat el SAC`} />
            <Figure label="Avisos repetits fusionats sols" value={num(a.ia.autoMerges)} note="Text més d'un 90 % igual" />
            <Figure label="Amb dades climàtiques" value={a.ia.climatePct != null ? `${a.ia.climatePct} %` : "..."} note="De fonts fixes, amb font i hora" />
          </div>
        </Section>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Section title="Cost de cada episodi"><Bars format={eur} rows={a.perEvent.map((e) => ({ id: e._id, n: e.total, hint: `${e.count} incidències, operativitat mínima ${num(e.lowest)} %`, label: <Link href={`/episodis/${e._id}`} className="flex items-start gap-2 hover:underline"><PhenomenonIcon id={e.phenomenon} size={16} className="mt-0.5 shrink-0 text-muted" /><span>{e.name}<span className="block text-[.87rem] text-muted">{fmtDay(e.start)}</span></span></Link> }))} /></Section>
          <Section title="Temps fins a resoldre, per prioritat" aside={<span className="inline-flex items-center gap-2 text-[.87rem] text-muted"><i className="h-4 border-l-2 border-dashed border-muted" />Objectiu</span>}><Bars format={(n) => duration(n)} rows={a.byPriority.filter((p) => p.median != null).map((p) => ({ id: p.id, n: p.median!, target: p.target, hint: `Objectiu: ${duration(p.target)}`, label: <span className="flex items-center gap-2"><PriorityBadge p={p.id} /><span>{PRIORITIES[p.id].label}<span className="block text-[.87rem] text-muted">Objectiu: {duration(p.target)}</span></span></span> }))} /></Section>
          <Section title="Zones amb més incidències"><Bars rows={a.byZone.slice(0, 8).map((z) => ({ id: z.id, n: z.n, label: zone(z.id)?.name ?? z.id }))} /></Section>
          <Section title="Tipus d'impacte"><Bars rows={a.byImpact.slice(0, 8).map((z) => ({ id: z.id, n: z.n, label: <span className="flex items-center gap-2"><ImpactIcon id={z.id as ImpactId} size={16} className="shrink-0 text-muted" />{IMPACTS[z.id as ImpactId].label}</span> }))} /></Section>
          <Section title="Fenomen que les causa"><Bars rows={a.byPhenomenon.map((z) => ({ id: z.id, n: z.n, label: <span className="flex items-center gap-2"><PhenomenonIcon id={z.id as PhenomenonId} size={16} className="shrink-0 text-muted" />{PHENOMENA[z.id as PhenomenonId].label}</span> }))} /></Section>
          <Section title="Qui avisa i per on">
            <Bars rows={a.byReporter.map((z) => ({ id: z.id, n: z.n, label: REPORTERS[z.id as ReporterId] }))} />
            <h3 className="mt-5 mb-2.5 border-t border-line pt-4 font-semibold">Canal</h3><Bars rows={a.byChannel.map((z) => ({ id: z.id, n: z.n, label: CHANNELS[z.id as ChannelId] }))} />
          </Section>
        </div>
      </>}
    </div>
  );
}
