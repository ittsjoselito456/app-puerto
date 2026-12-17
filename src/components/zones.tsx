"use client";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { AREAS, OP_STATUSES, type OpStatusId } from "@/lib/domain";
import { duration, eur } from "@/lib/format";
import type { Zone } from "@/lib/types";
import { useApp } from "./app";
import { Button, Choice, Dialog, Field, OpBadge, Section, useAction } from "./ui";

const ORDER: Record<OpStatusId, number> = { aturat: 0, limitat: 1, operatiu: 2 };
export function ZoneList({ onPick }: { onPick: (id: string) => void }) {
  const { zones, now, settings } = useApp();
  const [all, setAll] = useState(false);
  const sorted = [...zones].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.criticality - a.criticality || a.name.localeCompare(b.name));
  const off = sorted.filter((z) => z.status !== "operatiu");
  const list = all ? sorted : off;
  return (
    <Section title="Estat de les zones" pad={false} aside={<button type="button" onClick={() => setAll(!all)} className="font-semibold text-brand underline underline-offset-3">{all ? "Només les afectades" : `Totes (${zones.length})`}</button>}>
      {!list.length && <p className="px-4 pb-6 text-muted">Totes les zones estan operatives.</p>}
      <ul className="max-h-[27rem] overflow-y-auto border-t border-line">
        {list.map((z) => (
          <li key={z._id} className="border-b border-line last:border-0">
            <button type="button" onClick={() => onPick(z._id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-sunken">
              <span className="min-w-0 flex-1"><span className="block font-semibold">{z.name}</span><span className="block truncate text-[.87rem] text-muted">{z.status === "operatiu" ? AREAS[z.area] : `${z.statusReason || "Sense motiu"} · fa ${duration((now - +new Date(z.statusSince)) / 60_000)}${z.costHour ? ` · ${eur(z.costHour * (z.status === "aturat" ? 1 : settings.limitedFactor))}/h` : ""}`}</span></span>
              <OpBadge s={z.status} /><ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
export function ZoneDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { zone, org, can, user } = useApp();
  const z = zone(id) as Zone<string>;
  const { busy, run } = useAction();
  const [status, setStatus] = useState<OpStatusId>(z.status), [reason, setReason] = useState(z.statusReason);
  const edit = can("actualitza") && user.role !== "extern";
  const save = async () => { if (await run(() => api(`/api/zones/${id}`, { method: "PATCH", body: { status, reason } }), `${z.name}: ${OP_STATUSES[status].label.toLowerCase()}`)) onClose(); };
  return (
    <Dialog open onClose={onClose} title={z.name} footer={edit ? <><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} onClick={save} disabled={status !== "operatiu" && reason.trim().length < 3}>Desa l'estat</Button></> : undefined}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2"><div><dt className="text-muted">Responsable</dt><dd className="font-semibold">{org(z.orgId)?.name}</dd></div>{z.costHour > 0 && <div><dt className="text-muted">Cost si s'atura</dt><dd className="font-semibold">{eur(z.costHour)} per hora</dd></div>}</dl>
      {z.approx && <p className="rounded-lg bg-warn-soft p-3 text-warn">La posició al mapa és aproximada.</p>}
      {edit ? <>
        <div className="grid gap-2"><span className="font-semibold">Com està ara?</span><Choice label="Estat de la zona" cols="grid-cols-3" value={status} onChange={setStatus} options={(["operatiu", "limitat", "aturat"] as const).map((v) => ({ v, label: OP_STATUSES[v].label }))} /></div>
        {status !== "operatiu" && <Field label="Per què?" hint="Ho veuran tots els equips.">{(fid) => <input id={fid} className="field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Grues aturades pel vent" />}</Field>}
      </> : <p><OpBadge s={z.status} /> {z.statusReason}</p>}
    </Dialog>
  );
}