"use client";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useApp } from "@/components/app";
import { RecoveryChart } from "@/components/charts";
import { Button, Empty, Loading } from "@/components/ui";
import { useApi } from "@/lib/client";
import { IMPACTS, LEVELS, PHASES, PHENOMENA, PORT_AUTHORITY, SEVERITIES, STATUSES } from "@/lib/domain";
import { duration, eur, fmtDate, fmtDateTime, num, plural } from "@/lib/format";
import type { EventDetail } from "../../episodis/[id]/page";

/** Informe d'episodi a punt per imprimir o desar com a PDF. */
export default function Informe() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<EventDetail>(`/api/events/${id}`);
  const { zone, org, demo, now } = useApp();
  if (error?.status === 404) return <Empty title="No s'ha trobat aquest episodi" />;
  if (!data) return <Loading rows={7} />;
  const { event: e, stats: s } = data;
  const real = s.incidents.filter((i) => i.status !== "descartada");
  const params = PHENOMENA[e.phenomenon].params.filter((p) => e.params[p.k]);
  return (
    <div className="mx-auto max-w-[860px]">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/episodis/${e._id}`} className="inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft size={16} />Torna a l'episodi</Link>
        <Button variant="primary" onClick={() => window.print()}><Printer size={17} />Imprimeix o desa en PDF</Button>
      </div>
      <article className="card grid gap-8 p-6 sm:p-10 print:border-0 print:p-0">
        <header className="border-b-4 border-brand pb-5">
          <p className="text-muted">{PORT_AUTHORITY} · Informe d'episodi climàtic {e._id}</p>
          <h1 className="mt-2 text-[2.2rem]">{e.name}</h1>
          <p className="mt-2">{fmtDate(e.start)}{e.end ? ` a ${fmtDate(e.end)}` : ", encara obert"} · Nivell {LEVELS[e.level].label.toLowerCase()} · {params.map((p) => `${p.label.toLowerCase()} ${e.params[p.k]} ${p.unit}`.trim()).join(", ")}</p>
          {demo && <p className="mt-2 font-semibold text-warn">Dades de demostració: dates, imports i incidències no són reals.</p>}
        </header>
        <section>
          <h2 className="mb-2 text-[1.35rem]">Resum</h2>
          <p className="text-[1.07rem]">L'episodi {e.end ? "va durar" : "fa"} {duration(s.durationH * 60)}{e.end ? "" : " que està obert"} i va generar {plural(s.count, "incidència", "incidències")}. L'operativitat del port va baixar fins al {num(s.lowest)} %. El cost total estimat és de {eur(s.total)}{s.downtime.cost ? `, dels quals ${eur(s.downtime.cost)} corresponen a activitat aturada` : ""}.{s.medianAck != null && ` La meitat dels avisos es van assignar en menys de ${duration(s.medianAck)}`}{s.medianResolve != null && ` i es van resoldre en menys de ${duration(s.medianResolve)}`}{(s.medianAck != null) && "."}</p>
        </section>
        <section><h2 className="mb-2 text-[1.35rem]">Operativitat del port</h2><RecoveryChart data={s.curve} height={180} /></section>
        <section>
          <h2 className="mb-2 text-[1.35rem]">Costos estimats</h2>
          <table className="w-full"><tbody>{[["Activitat aturada", s.downtime.cost], ["Danys i afectacions", s.damages], ["Feines de reparació", s.works], ["Total", s.total]].map(([k, v]) => <tr key={k} className="border-b border-line last:font-bold"><th scope="row" className="py-1.5 text-left font-[inherit]">{k}</th><td className="tnum text-right">{eur(v as number)}</td></tr>)}</tbody></table>
        </section>
        <section>
          <h2 className="mb-2 text-[1.35rem]">Incidències</h2>
          <div className="overflow-x-auto"><table className="w-full text-[.9rem]"><thead><tr className="border-b-2 border-line text-left"><th className="py-1.5 pr-3">Codi</th><th className="pr-3">Què i on</th><th className="pr-3">Severitat</th><th className="pr-3">Responsable</th><th className="pr-3">Estat</th><th className="text-right">Cost</th></tr></thead>
            <tbody>{real.map((i) => <tr key={i._id} className="border-b border-line align-top"><td className="tnum py-1.5 pr-3 whitespace-nowrap">{i._id}</td><td className="pr-3"><b className="font-semibold">{i.title}</b><br /><span className="text-muted">{IMPACTS[i.impact].label}, {zone(i.zoneId)?.name}</span></td><td className="pr-3">{SEVERITIES[i.severity].label}</td><td className="pr-3">{org(i.orgId)?.short ?? "Sense assignar"}</td><td className="pr-3">{STATUSES[i.status].label}</td><td className="tnum text-right whitespace-nowrap">{i.econ.cost != null ? eur(i.econ.cost) : "Pendent"}</td></tr>)}</tbody></table></div>
        </section>
        <section><h2 className="mb-2 text-[1.35rem]">Fases i tasques</h2>
          <ul className="grid gap-1">{e.phases.map((p, k) => <li key={k} className="flex justify-between gap-4 border-b border-line py-1"><span>{PHASES[p.phase].label}</span><span className="tnum">{fmtDateTime(p.at)}</span></li>)}</ul>
          <p className="mt-2">{e.tasks.filter((t) => t.done).length} de {e.tasks.length} tasques del protocol completades.</p>
        </section>
        {e.lessons && <section><h2 className="mb-2 text-[1.35rem]">Què hem après</h2><p className="whitespace-pre-line">{e.lessons}</p></section>}
        <footer className="border-t border-line pt-3 text-[.87rem] text-muted">Responsable del registre: {e.responsible}. Informe generat el {fmtDate(now)}.</footer>
      </article>
    </div>
  );
}
