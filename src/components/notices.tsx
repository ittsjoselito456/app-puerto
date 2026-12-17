"use client";
import { Check, CheckCheck, Megaphone, Send } from "lucide-react";
import { useState } from "react";
import { api, useApi } from "@/lib/client";
import { fmtDateTime } from "@/lib/format";
import type { Notice } from "@/lib/types";
import { useApp } from "./app";
import { Button, Chips, Dialog, Empty, Field, Loading, Pill, Toggle, cx, useAction } from "./ui";

export function NoticeCard({ n }: { n: Notice<string> }) {
  const { org, user, can } = useApp();
  const { busy, run } = useAction();
  const mine = n.orgIds.includes(user.orgId) && !n.acks.some((a) => a.orgId === user.orgId) && can("actualitza");
  const missing = n.orgIds.filter((o) => !n.acks.some((a) => a.orgId === o));
  return (
    <article className={cx("rounded-xl border p-3.5", mine ? "border-accent bg-accent-soft" : "border-line bg-surface")}>
      <div className="flex flex-wrap items-center gap-2">{n.urgent && <Pill className="bg-[#c62828] text-white">Urgent</Pill>}<h3 className="font-semibold">{n.title}</h3></div>
      {n.body && <p className="mt-1 whitespace-pre-line">{n.body}</p>}
      <p className="mt-2 text-[.87rem] text-muted">{n.by} · {fmtDateTime(n.at)}{n.email === "enviat" && " · També per correu"}{n.email === "error" && " · El correu ha fallat"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[.87rem]">
        <CheckCheck size={16} className={missing.length ? "text-muted" : "text-ok"} aria-hidden /><b className="tnum font-semibold">{n.acks.length} de {n.orgIds.length} confirmats</b>
        {missing.length > 0 && <span className="text-muted">Falta: {missing.map((o) => org(o)?.short ?? o).join(", ")}</span>}
      </div>
      {mine && <Button variant="primary" size="sm" className="mt-3" busy={busy} onClick={() => run(() => api(`/api/notices/${n._id}/ack`, { method: "POST" }), "Lectura confirmada")}><Check size={16} />Confirma que l'has llegit</Button>}
    </article>
  );
}
export function NoticesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { can } = useApp();
  const { data } = useApi<Notice<string>[]>(open ? "/api/notices" : null);
  const [writing, setWriting] = useState(false);
  return <>
    <Dialog open={open && !writing} onClose={onClose} title="Avisos entre equips" footer={can("comunica") && <Button variant="brand" onClick={() => setWriting(true)}><Megaphone size={17} />Envia un avís</Button>}>
      {!data ? <Loading rows={3} /> : data.length ? <div className="grid gap-3">{data.map((n) => <NoticeCard key={n._id} n={n} />)}</div> : <Empty icon={<Megaphone size={30} />} title="Encara no hi ha avisos">Aquí veuràs els missatges entre el port, l'Ajuntament, les terminals i la resta d'equips.</Empty>}
    </Dialog>
    {writing && <NoticeDialog onClose={() => setWriting(false)} />}
  </>;
}
export function NoticeDialog({ onClose, eventId = null, incidentId = null, title: t0 = "", to = [] }: { onClose: () => void; eventId?: string | null; incidentId?: string | null; title?: string; to?: string[] }) {
  const { orgs, activeEvent } = useApp();
  const { busy, run } = useAction();
  const [title, setTitle] = useState(t0), [body, setBody] = useState(""), [urgent, setUrgent] = useState(false), [orgIds, setOrgs] = useState<string[]>(to);
  const send = async () => { if (await run(() => api("/api/notices", { body: { title, body, urgent, orgIds, incidentId, eventId: eventId ?? activeEvent?._id ?? null } }), "Avís enviat")) onClose(); };
  return (
    <Dialog open onClose={onClose} title="Envia un avís" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={title.trim().length < 3 || !orgIds.length} onClick={send}><Send size={16} />Envia a {orgIds.length || "..."}</Button></>}>
      <div className="grid gap-2"><div className="flex items-center justify-between gap-3"><span className="font-semibold">A qui</span><button type="button" className="font-semibold text-brand underline underline-offset-3" onClick={() => setOrgs(orgIds.length === orgs.length ? [] : orgs.map((o) => o._id))}>{orgIds.length === orgs.length ? "Treu-los tots" : "Tria'ls tots"}</button></div><Chips label="Destinataris" value={orgIds} onChange={setOrgs} options={orgs.map((o) => ({ v: o._id, label: o.short }))} /></div>
      <Field label="Títol">{(id) => <input id={id} className="field" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tall del Dic de Llevant" />}</Field>
      <Field label="Missatge" optional>{(id) => <textarea id={id} className="field min-h-28" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
      <Toggle checked={urgent} onChange={setUrgent} label="És urgent" help="Es marca en vermell i surt primer" />
    </Dialog>
  );
}