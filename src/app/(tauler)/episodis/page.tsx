"use client";
import { ChevronRight, CloudLightning, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { OpenEventDialog } from "@/components/event-forms";
import { PhenomenonIcon } from "@/components/icons";
import { Button, Empty, LevelBadge, Loading, Pill, cx } from "@/components/ui";
import { WeatherPanel } from "@/components/weather";
import { useApi } from "@/lib/client";
import { PHASES, PHENOMENA } from "@/lib/domain";
import { duration, fmtDate, plural } from "@/lib/format";
import type { ClimateEvent } from "@/lib/types";

type Row = ClimateEvent<string> & { incidents: number };

export default function Episodis() {
  const { can, now } = useApp();
  const { data } = useApi<Row[]>("/api/events");
  const [open, setOpen] = useState(false);
  if (!data) return <Loading rows={6} />;
  const active = data.filter((e) => e.phase !== "tancat"), past = data.filter((e) => e.phase === "tancat");
  return (
    <div className="grid gap-5">
      <PageTitle title="Episodis climàtics" sub="Un episodi agrupa tot el que passa durant un temporal: protocol, avisos, incidències i costos.">
        {can("episodis") && <Button variant="primary" onClick={() => setOpen(true)}><Plus size={18} />Obre un episodi</Button>}
      </PageTitle>

      {active.map((e) => {
        const done = e.tasks.filter((t) => t.done).length;
        return (
          <Link key={e._id} href={`/episodis/${e._id}`} className="card grid items-center gap-x-6 gap-y-4 border-accent p-5 hover:bg-sunken md:grid-cols-[auto_minmax(0,1fr)_auto]">
            <span className="grid size-16 place-items-center rounded-2xl bg-accent text-accent-ink"><PhenomenonIcon id={e.phenomenon} size={32} /></span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2"><LevelBadge l={e.level} /><Pill className="bg-accent-soft text-accent">{PHASES[e.phase].label}</Pill></span>
              <span className="mt-1.5 block text-[1.5rem] leading-tight font-semibold">{e.name}</span>
              <span className="text-muted">Fa {duration((now - +new Date(e.start)) / 60_000)} · {plural(e.incidents, "incidència", "incidències")} · {done} de {e.tasks.length} tasques fetes</span>
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-brand">Obre'l<ChevronRight size={18} /></span>
          </Link>
        );
      })}
      <WeatherPanel />

      <section>
        <h2 className="mb-3 text-[1.25rem]">Episodis anteriors</h2>
        {past.length ? (
          <ul className="card overflow-hidden">
            {past.map((e) => (
              <li key={e._id} className="border-b border-line last:border-0">
                <Link href={`/episodis/${e._id}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-sunken md:grid-cols-[auto_minmax(0,1fr)_9rem_8rem_auto]">
                  <span className={cx("grid size-10 place-items-center rounded-lg bg-brand-soft text-brand")}><PhenomenonIcon id={e.phenomenon} size={20} /></span>
                  <span className="min-w-0"><span className="block leading-snug font-semibold">{e.name}</span><span className="text-[.87rem] text-muted">{PHENOMENA[e.phenomenon].label} · {fmtDate(e.start)}</span></span>
                  <span className="col-start-2 text-[.93rem] md:col-start-3">{plural(e.incidents, "incidència", "incidències")}</span>
                  <span className="col-start-2 text-[.93rem] text-muted md:col-start-4">{e.end ? duration((+new Date(e.end) - +new Date(e.start)) / 60_000) : ""}</span>
                  <span className="col-start-2 md:col-start-5"><LevelBadge l={e.level} /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <div className="card"><Empty icon={<CloudLightning size={28} />} title="Encara no n'hi ha cap de tancat" /></div>}
      </section>
      {open && <OpenEventDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
