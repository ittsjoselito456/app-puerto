"use client";
import { Hammer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { IMPACTS } from "@/lib/domain";
import { eur, num, parseNumber, since } from "@/lib/format";
import type { Incident, WorkOrder } from "@/lib/types";
import { useApp } from "./app";
import { Button, Dialog, Field, OrderBadge, PriorityBadge, cx, useAction } from "./ui";

export function OrderCard({ o, inline }: { o: WorkOrder<string>; inline?: boolean }) {
  const { org, zone, can, now, user } = useApp();
  const { busy, run } = useAction();
  const [edit, setEdit] = useState(false);
  const mayEdit = can("actualitza") && (user.role !== "extern" || o.orgId === user.orgId);
  const patch = (body: unknown, ok?: string) => run(() => api(`/api/orders/${o._id}`, { method: "PATCH", body }), ok);
  const open = o.status === "pendent" || o.status === "en_curs";
  const done = o.steps.filter((s) => s.done).length;
  return (
    <article className="rounded-xl border border-line bg-surface p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        {!inline && <PriorityBadge p={o.priority} />}<span className="tnum text-[.87rem] text-muted">{o._id}</span>{inline && <OrderBadge s={o.status} />}
        <span className="ml-auto text-[.87rem] text-muted">{since(o.createdAt, now)}</span>
      </div>
      <h3 className="mt-1.5 leading-snug font-semibold">{inline ? o.title : <Link href={`/incidencies/${o.incidentId}`} className="hover:underline">{o.title}</Link>}</h3>
      <p className="text-[.93rem] text-muted">{[org(o.orgId)?.name, o.crew, !inline && zone(o.zoneId)?.name].filter(Boolean).join(" · ")}</p>
      <ul className="mt-2.5 grid gap-0.5">
        {o.steps.map((s, k) => (
          <li key={k}>
            <label className={cx("flex min-h-8 items-center gap-2.5", mayEdit && open ? "cursor-pointer" : "cursor-default")}>
              <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--ok)]" checked={s.done} disabled={!mayEdit || !open || busy} onChange={(e) => patch({ step: { index: k, done: e.target.checked } })} />
              <span className={s.done ? "text-muted line-through decoration-1" : ""}>{s.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-[.87rem]">
        <span className="tnum text-muted">{done} de {o.steps.length} passos</span>
        <span className="text-muted">ROSMIMAN: <b className="font-semibold text-ink">{o.rosmiman.ref || (o.rosmiman.exportedAt ? "Exportada" : "Pendent")}</b></span>
        {o.hours != null && <span className="tnum text-muted">{num(o.hours, 1)} h</span>}
        {o.cost != null && <span className="tnum text-muted">{eur(o.cost)}</span>}
        {mayEdit && (
          <span className="ml-auto flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setEdit(true)}>Edita</Button>
            {o.status === "pendent" && <Button size="sm" variant="brand" busy={busy} onClick={() => patch({ status: "en_curs" }, "Ordre començada")}>Comença</Button>}
            {o.status === "en_curs" && <Button size="sm" variant="brand" busy={busy} onClick={() => patch({ status: "feta" }, "Ordre acabada")}>Acaba</Button>}
          </span>
        )}
      </div>
      {edit && <EditOrder o={o} onClose={() => setEdit(false)} />}
    </article>
  );
}

function EditOrder({ o, onClose }: { o: WorkOrder<string>; onClose: () => void }) {
  const { busy, run } = useAction();
  const [crew, setCrew] = useState(o.crew);
  const [ref, setRef] = useState(o.rosmiman.ref);
  const [hours, setHours] = useState(o.hours?.toString().replace(".", ",") ?? "");
  const [cost, setCost] = useState(o.cost?.toString().replace(".", ",") ?? "");
  const [notes, setNotes] = useState(o.notes);
  const save = async () => {
    const ok = await run(async () => {
      const h = parseNumber(hours), c = parseNumber(cost);
      if (Number.isNaN(h) || Number.isNaN(c)) throw new Error("Les hores i el cost han de ser números");
      await api(`/api/orders/${o._id}`, { method: "PATCH", body: { crew, rosmimanRef: ref, hours: h, cost: c, notes } });
    }, "Ordre actualitzada");
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} title={`Edita ${o._id}`} footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} onClick={save}>Desa</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Equip o persona">{(id) => <input id={id} className="field" maxLength={80} value={crew} onChange={(e) => setCrew(e.target.value)} placeholder="Brigada 2" />}</Field>
        <Field label="Número a ROSMIMAN" optional>{(id) => <input id={id} className="field tnum" maxLength={40} value={ref} onChange={(e) => setRef(e.target.value)} />}</Field>
        <Field label="Hores de feina" optional>{(id) => <input id={id} className="field tnum" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />}</Field>
        <Field label="Cost (€)" optional>{(id) => <input id={id} className="field tnum" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />}</Field>
      </div>
      <Field label="Notes" optional>{(id) => <textarea id={id} className="field min-h-20" maxLength={1500} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
    </Dialog>
  );
}

export function NewOrderDialog({ i, onClose }: { i: Incident<string>; onClose: () => void }) {
  const { orgs } = useApp();
  const { busy, run } = useAction();
  const [title, setTitle] = useState("");
  const [orgId, setOrg] = useState<string>(i.orgId ?? IMPACTS[i.impact].org);
  const [crew, setCrew] = useState("");
  const create = async () => { if (await run(() => api(`/api/incidents/${i._id}/orders`, { body: { title, orgId, crew } }), "Ordre creada")) onClose(); };
  return (
    <Dialog open onClose={onClose} title="Nova ordre de treball" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={title.trim().length < 3} onClick={create}><Hammer size={16} />Crea l'ordre</Button></>}>
      <Field label="Què cal fer?">{(id) => <input id={id} className="field" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reposar el panell de trànsit" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Qui ho fa?">{(id) => <select id={id} className="field" value={orgId} onChange={(e) => setOrg(e.target.value)}>{orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}</select>}</Field>
        <Field label="Equip o persona" optional>{(id) => <input id={id} className="field" maxLength={80} value={crew} onChange={(e) => setCrew(e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
