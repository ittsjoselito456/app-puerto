"use client";
import { ArrowLeft, ArrowRight, Check, Download, FileText, Megaphone, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app";
import { Figure, RecoveryChart } from "@/components/charts";
import { Deadline } from "@/components/deadline";
import { ParamFields } from "@/components/event-forms";
import { ImpactIcon, PhenomenonIcon } from "@/components/icons";
import { NoticeCard, NoticeDialog } from "@/components/notices";
import { Button, Choice, Dialog, Empty, Field, LevelBadge, Loading, PriorityBadge, Section, StatusBadge, cx, useAction } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { LEVELS, PHASES, PHASE_ORDER, PHENOMENA, type LevelId, type PhaseId } from "@/lib/domain";
import { duration, eur, fmtDateTime, num, plural } from "@/lib/format";
import type { ClimateEvent, Incident, Notice } from "@/lib/types";

export interface EventDetail {
  event: ClimateEvent<string>;
  stats: {
    incidents: Incident<string>[]; notices: Notice<string>[]; curve: { t: string; v: number }[];
    downtime: { cost: number; hours: number; byZone: Record<string, { cost: number; hours: number }> };
    damages: number; works: number; total: number; open: number; count: number; medianAck: number | null; medianResolve: number | null; lowest: number; durationH: number;
  };
}
const NEXT_PHASE: Partial<Record<PhaseId, { to: PhaseId; label: string; text: string }>> = {
  vigilancia: { to: "emergencia", label: "Passa a emergència", text: "Quan el temporal ja estigui afectant el port." },
  emergencia: { to: "recuperacio", label: "Passa a recuperació", text: "Quan hagi passat el perill i toqui tornar a la normalitat." },
  recuperacio: { to: "tancat", label: "Tanca l'episodi", text: "Quan totes les zones tornin a estar operatives." },
};

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<EventDetail>(`/api/events/${id}`);
  const { can, org, zone, orgs, user } = useApp();
  const { busy, run } = useAction();
  const [dlg, setDlg] = useState<"notice" | "params" | "task" | "lessons" | null>(null);
  const [view, setView] = useState<PhaseId | null>(null);
  if (error?.status === 404) return <Empty title="No s'ha trobat aquest episodi"><Link href="/episodis" className="font-semibold text-brand underline">Torna a la llista</Link></Empty>;
  if (!data) return <Loading rows={7} />;
  const { event: e, stats: s } = data;
  const patch = (body: unknown, ok?: string) => run(() => api(`/api/events/${e._id}`, { method: "PATCH", body }), ok);
  const edit = can("episodis"), closed = e.phase === "tancat";
  const next = NEXT_PHASE[e.phase], shown = view ?? e.phase;
  const tasks = e.tasks.filter((t) => t.phase === shown);
  const params = PHENOMENA[e.phenomenon].params.filter((p) => e.params[p.k]);
  const byZone = Object.entries(s.downtime.byZone).sort((a, b) => b[1].cost - a[1].cost);

  return (
    <div className="grid gap-4">
      <div>
        <Link href="/episodis" className="inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft size={16} />Episodis</Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5"><LevelBadge l={e.level} /><span className="tnum text-muted">{e._id}</span></div>
            <h1 className="mt-2 flex items-center gap-3 text-[1.85rem]"><PhenomenonIcon id={e.phenomenon} size={30} className="shrink-0 text-brand" />{e.name}</h1>
            <p className="mt-1 text-muted">{params.length ? params.map((p) => `${p.label}: ${e.params[p.k]}${p.unit ? ` ${p.unit}` : ""}`).join(" · ") : "Encara no hi ha paràmetres meteorològics."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {edit && <Button onClick={() => setDlg("params")}><Pencil size={16} />Nivell i paràmetres</Button>}
            {user.role !== "extern" && <a href={`/api/export/pde?event=${e._id}`} download className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 font-semibold hover:bg-sunken"><Download size={16} />Puertos del Estado</a>}
            {user.role !== "extern" && <Link href={`/informe/${e._id}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 font-semibold hover:bg-sunken"><FileText size={16} />Informe</Link>}
            {can("comunica") && !closed && <Button variant="brand" onClick={() => setDlg("notice")}><Megaphone size={17} />Envia un avís</Button>}
          </div>
        </div>
      </div>

      <section className="card overflow-hidden">
        <ol className="grid grid-cols-2 sm:grid-cols-4">
          {PHASE_ORDER.map((p, k) => {
            const cur = PHASE_ORDER.indexOf(e.phase), on = p === e.phase, done = k < cur;
            const when = [...e.phases].reverse().find((x) => x.phase === p);
            const ts = e.tasks.filter((t) => t.phase === p);
            return (
              <li key={p} aria-current={on ? "step" : undefined} className="border-r border-b border-line last:border-r-0">
                <button type="button" aria-pressed={shown === p} onClick={() => setView(p)} className={cx("h-full w-full px-4 py-3 text-left", on ? "bg-brand text-surface" : done ? "bg-ok-soft" : "hover:bg-sunken", shown === p && "shadow-[inset_0_-4px_0_var(--accent)]")}>
                  <span className="flex items-center gap-1.5 text-[1.07rem] font-semibold">{done && <Check size={16} className="text-ok" aria-hidden />}{PHASES[p].label}</span>
                  <span className={cx("block text-[.87rem]", on ? "opacity-90" : "text-muted")}>{when && (done || on) ? fmtDateTime(when.at) : PHASES[p].help}</span>
                  <span className={cx("tnum block text-[.87rem]", on ? "opacity-90" : "text-muted")}>{ts.filter((t) => t.done).length} de {ts.length} tasques</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[1.1rem]">Tasques de {PHASES[shown].label.toLowerCase()}</h2>{edit && <Button size="sm" onClick={() => setDlg("task")}><Plus size={16} />Afegeix una tasca</Button>}</div>
          <ul className="grid gap-x-6 lg:grid-cols-2">
            {tasks.map((t) => (
              <li key={t.id}>
                <label className={cx("flex min-h-12 items-start gap-3 border-b border-line py-2.5", edit ? "cursor-pointer" : "cursor-default")}>
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--ok)]" checked={t.done} disabled={!edit || busy} onChange={(ev) => patch({ task: { id: t.id, done: ev.target.checked } })} />
                  <span><span className={t.done ? "text-muted" : "font-medium"}>{t.text}</span><span className="block text-[.87rem] text-muted">{org(t.orgId)?.name}{t.done && t.doneAt && ` · Feta per ${t.doneBy}, ${fmtDateTime(t.doneAt)}`}</span></span>
                </label>
              </li>
            ))}
          </ul>
          {!tasks.length && <p className="py-3 text-muted">Aquesta fase no té tasques.</p>}
          {edit && next && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sunken p-3.5">
              <p>{next.text}{e.tasks.some((t) => t.phase === e.phase && !t.done) && <span className="block text-muted">Encara hi ha tasques d'aquesta fase per fer.</span>}</p>
              <Button variant="primary" busy={busy} onClick={async () => { if (await patch({ phase: next.to }, `Fase: ${PHASES[next.to].label}`)) setView(null); }}>{next.label}<ArrowRight size={17} /></Button>
            </div>
          )}
          {edit && closed && <div className="mt-4"><Button size="sm" busy={busy} onClick={() => patch({ phase: "recuperacio" }, "Episodi reobert")}>Torna a obrir l'episodi</Button></div>}
        </div>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Section title="Com es recupera el port">
            <RecoveryChart data={s.curve} height={190} />
            <div className="mt-4 grid grid-cols-2 gap-5 2xl:grid-cols-4">
              <Figure label={closed ? "Durada" : "Porta obert"} value={duration(s.durationH * 60)} />
              <Figure label="Punt més baix" value={`${num(s.lowest)} %`} />
              <Figure label="Temps fins a assignar" value={s.medianAck != null ? duration(s.medianAck) : "..."} note="Mediana" />
              <Figure label="Temps fins a resoldre" value={s.medianResolve != null ? duration(s.medianResolve) : "..."} note="Mediana" />
            </div>
          </Section>
          <Section title={user.role === "extern" ? "Incidències on participeu" : plural(s.count, "incidència", "incidències")} pad={false} aside={user.role !== "extern" && s.count > 0 && <span className="text-muted">{s.open ? `${s.open} obertes` : "Totes resoltes"}</span>}>
            {s.incidents.length ? (
              <ul className="border-t border-line">
                {s.incidents.map((i) => (
                  <li key={i._id} className="border-b border-line last:border-0">
                    <Link href={`/incidencies/${i._id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-sunken">
                      <PriorityBadge p={i.priority} /><span className="flex min-w-48 flex-1 items-start gap-2 leading-snug font-medium"><ImpactIcon id={i.impact} size={17} className="mt-0.5 shrink-0 text-muted" />{i.title}</span><Deadline i={i} className="text-[.87rem]" /><StatusBadge s={i.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="px-4 pb-4 text-muted">{user.role === "extern" ? "El port encara no us n'ha assignat cap en aquest episodi." : "Els avisos que arribin durant l'episodi s'hi afegiran sols."}</p>}
          </Section>
          <Section title="Què hem après" aside={edit && <Button size="sm" onClick={() => setDlg("lessons")}><Pencil size={15} />Edita</Button>}><p className={cx("whitespace-pre-line", !e.lessons && "text-muted")}>{e.lessons || "S'omple en tancar l'episodi, per estar més preparats per al proper."}</p></Section>
        </div>
        <div className="grid min-w-0 gap-4">
          {user.role !== "extern" && <Section title="Cost de l'episodi">
            <p className="figure text-[2.6rem]">{eur(s.total)}</p>
            <dl className="mt-4 grid gap-2">
              {[["Activitat aturada", s.downtime.cost], ["Danys i afectacions", s.damages], ["Feines de reparació", s.works]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-t border-line pt-2"><dt>{k}</dt><dd className="tnum font-semibold">{eur(v as number)}</dd></div>)}
            </dl>
            {byZone.length > 0 && <details className="mt-4"><summary className="font-semibold text-brand">Detall per zona</summary><dl className="mt-2 grid gap-1.5">{byZone.map(([zid, v]) => <div key={zid} className="flex justify-between gap-4"><dt>{zone(zid)?.name} <span className="text-muted">({num(v.hours, 1)} h)</span></dt><dd className="tnum">{eur(v.cost)}</dd></div>)}</dl></details>}
            <p className="mt-4 text-[.87rem] text-muted">Estimació. Depèn del cost per hora de cada zona, que s'ajusta a Configuració.</p>
          </Section>}
          <Section title="Avisos enviats">{s.notices.length ? <div className="grid gap-2">{s.notices.map((n) => <NoticeCard key={n._id} n={n} />)}</div> : <p className="text-muted">Encara no se n'ha enviat cap.</p>}</Section>
          <Section title="Cronologia">
            {edit && <NoteForm busy={busy} onAdd={(t) => patch({ note: t }, "Nota afegida")} />}
            <ol className="ml-1 grid max-h-96 gap-3 overflow-y-auto border-l-2 border-line pl-4">{[...e.log].reverse().map((l, k) => <li key={k}><p className={l.kind === "estat" ? "font-medium" : ""}>{l.text}</p><p className="text-[.87rem] text-muted">{l.by} · {fmtDateTime(l.at)}</p></li>)}</ol>
          </Section>
        </div>
      </div>

      {dlg === "notice" && <NoticeDialog eventId={e._id} onClose={() => setDlg(null)} />}
      {dlg === "params" && <ParamsDialog e={e} onClose={() => setDlg(null)} onSave={(b) => patch(b, "Episodi actualitzat")} />}
      {dlg === "lessons" && <LessonsDialog value={e.lessons} onClose={() => setDlg(null)} onSave={(lessons) => patch({ lessons }, "Desat")} />}
      {dlg === "task" && <TaskDialog phase={shown} orgs={orgs.map((o) => ({ id: o._id, name: o.name }))} onClose={() => setDlg(null)} onSave={(addTask) => patch({ addTask }, "Tasca afegida")} />}
    </div>
  );
}

function NoteForm({ onAdd, busy }: { onAdd: (t: string) => Promise<boolean>; busy: boolean }) {
  const [v, set] = useState("");
  return <form className="mb-4 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (v.trim() && (await onAdd(v))) set(""); }}><input aria-label="Nota a la cronologia" className="field" maxLength={1000} placeholder="Apunta què ha passat" value={v} onChange={(e) => set(e.target.value)} /><Button type="submit" busy={busy} disabled={!v.trim()}>Apunta</Button></form>;
}
function ParamsDialog({ e, onClose, onSave }: { e: ClimateEvent<string>; onClose: () => void; onSave: (b: unknown) => Promise<boolean> }) {
  const [name, setName] = useState(e.name), [level, setLevel] = useState<LevelId>(e.level), [params, setParams] = useState(e.params);
  return (
    <Dialog open onClose={onClose} title="Nivell i paràmetres" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" onClick={async () => { if (await onSave({ name, level, params })) onClose(); }}>Desa</Button></>}>
      <Field label="Nom">{(id) => <input id={id} className="field" maxLength={100} value={name} onChange={(x) => setName(x.target.value)} />}</Field>
      <div className="grid gap-2"><span className="font-semibold">Nivell</span><Choice label="Nivell" cols="grid-cols-3" value={level} onChange={setLevel} options={(Object.keys(LEVELS) as LevelId[]).map((v) => ({ v, label: LEVELS[v].label, help: LEVELS[v].help }))} /></div>
      <div className="grid gap-2"><h3 className="font-semibold">Paràmetres de Puertos del Estado</h3><ParamFields phenomenon={e.phenomenon} value={params} onChange={setParams} /></div>
    </Dialog>
  );
}
function LessonsDialog({ value, onClose, onSave }: { value: string; onClose: () => void; onSave: (v: string) => Promise<boolean> }) {
  const [v, set] = useState(value);
  return <Dialog open onClose={onClose} title="Què hem après" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" onClick={async () => { if (await onSave(v)) onClose(); }}>Desa</Button></>}><Field label="Què ha funcionat i què cal canviar?">{(id) => <textarea id={id} className="field min-h-40" maxLength={4000} value={v} onChange={(e) => set(e.target.value)} />}</Field></Dialog>;
}
function TaskDialog({ phase: p0, orgs, onClose, onSave }: { phase: PhaseId; orgs: { id: string; name: string }[]; onClose: () => void; onSave: (t: { phase: PhaseId; text: string; orgId: string }) => Promise<boolean> }) {
  const [text, setText] = useState(""), [orgId, setOrg] = useState(orgs[0].id), [phase, setPhase] = useState(p0);
  return (
    <Dialog open onClose={onClose} title="Nova tasca" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" disabled={text.trim().length < 3} onClick={async () => { if (await onSave({ phase, text, orgId })) onClose(); }}>Afegeix</Button></>}>
      <Field label="Què cal fer?">{(id) => <input id={id} className="field" maxLength={160} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Qui?">{(id) => <select id={id} className="field" value={orgId} onChange={(e) => setOrg(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</Field>
        <Field label="En quina fase?">{(id) => <select id={id} className="field" value={phase} onChange={(e) => setPhase(e.target.value as PhaseId)}>{PHASE_ORDER.map((p) => <option key={p} value={p}>{PHASES[p].label}</option>)}</select>}</Field>
      </div>
    </Dialog>
  );
}
