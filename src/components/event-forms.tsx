"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { LEVELS, PHASES, PHENOMENA, PHENOMENON_IDS, protocolFor, type LevelId, type PhenomenonId } from "@/lib/domain";
import { useApp } from "./app";
import { PhenomenonIcon } from "./icons";
import { Button, Chips, Choice, Dialog, Field, cx, useAction } from "./ui";

export function ParamFields({ phenomenon, value, onChange }: { phenomenon: PhenomenonId; value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  return <div className="grid gap-4 sm:grid-cols-2">{PHENOMENA[phenomenon].params.map((x) => <Field key={x.k} label={x.unit ? `${x.label} (${x.unit})` : x.label} optional>{(id) => <input id={id} className="field tnum" maxLength={60} value={value[x.k] ?? ""} onChange={(e) => onChange({ ...value, [x.k]: e.target.value })} />}</Field>)}</div>;
}
/** Obrir un episodi: tria el fenomen i el protocol ja surt preparat. */
export function OpenEventDialog({ onClose, preset }: { onClose: () => void; preset?: { phenomenon: PhenomenonId; level: LevelId } }) {
  const { orgs, activeEvent } = useApp();
  const router = useRouter();
  const { busy, run } = useAction();
  const [ph, setPh] = useState<PhenomenonId | null>(preset?.phenomenon ?? null), [level, setLevel] = useState<LevelId>(preset?.level ?? "groc");
  const [phase, setPhase] = useState<"vigilancia" | "emergencia">("vigilancia"), [name, setName] = useState(""), [message, setMsg] = useState("");
  const suggested = (x: PhenomenonId) => [...new Set(protocolFor(x).map((t) => t.orgId))];
  const [notify, setNotify] = useState<string[]>(preset ? suggested(preset.phenomenon) : []);
  const submit = async () => {
    let id = "";
    if (await run(async () => { id = (await api<{ _id: string }>("/api/events", { body: { phenomenon: ph, level, phase, name, notify, message } }))._id; }, "Episodi obert")) { onClose(); router.push(`/episodis/${id}`); }
  };
  return (
    <Dialog open wide onClose={onClose} title="Obre un episodi climàtic" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={!ph} onClick={submit}>Obre i avisa {notify.length ? `${notify.length} equips` : ""}</Button></>}>
      {activeEvent && <p className="rounded-lg bg-warn-soft p-3 text-warn">Ja hi ha un episodi obert: {activeEvent.name}. Els avisos nous s'assignaran al més recent.</p>}
      <div className="grid gap-2"><span className="font-semibold">Quin fenomen?</span>
        <div role="radiogroup" aria-label="Fenomen" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{PHENOMENON_IDS.map((x) => <button key={x} type="button" role="radio" aria-checked={ph === x} onClick={() => { setPh(x); setNotify(suggested(x)); }} className={cx("flex min-h-12 items-center gap-2 rounded-lg border px-3 py-2 text-left leading-tight font-medium", ph === x ? "border-brand bg-brand-soft text-brand ring-1 ring-brand" : "border-line hover:bg-sunken")}><PhenomenonIcon id={x} className="shrink-0" />{PHENOMENA[x].label}</button>)}</div>
      </div>
      <div className="grid gap-2"><span className="font-semibold">Nivell d'avís</span><Choice label="Nivell" cols="grid-cols-3" value={level} onChange={setLevel} options={(Object.keys(LEVELS) as LevelId[]).map((v) => ({ v, label: <span className="inline-flex items-center gap-2"><i className="size-3 rounded-full" style={{ background: { groc: "#ffd84d", taronja: "#f08c1f", vermell: "#c62828" }[v] }} />{LEVELS[v].label}</span>, help: LEVELS[v].help }))} /></div>
      <div className="grid gap-2"><span className="font-semibold">Ja ha començat?</span><Choice label="Fase inicial" value={phase} onChange={setPhase} options={[{ v: "vigilancia", label: "Encara no", help: PHASES.vigilancia.help }, { v: "emergencia", label: "Sí, ja passa", help: PHASES.emergencia.help }]} /></div>
      {ph && <div className="grid gap-2"><span className="font-semibold">Qui cal avisar?</span><Chips label="Equips" value={notify} onChange={setNotify} options={orgs.map((o) => ({ v: o._id, label: o.short }))} /><p className="text-[.87rem] text-muted">Surten marcats els que tenen tasques al protocol.</p></div>}
      <Field label="Missatge per als equips" optional>{(id) => <textarea id={id} className="field min-h-20" maxLength={1000} value={message} onChange={(e) => setMsg(e.target.value)} />}</Field>
      <Field label="Nom de l'episodi" optional hint="Si el deixes buit, es posa sol.">{(id) => <input id={id} className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder={ph ? `${PHENOMENA[ph].long}...` : ""} />}</Field>
    </Dialog>
  );
}