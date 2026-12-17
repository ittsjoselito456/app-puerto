"use client";
import { Camera, GitMerge, Send, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { api, shrink } from "@/lib/client";
import { AREAS, ECON_TYPES, IMPACTS, IMPACT_IDS, PHENOMENA, PHENOMENON_IDS, initialSeverity, priorityOf, type EconId, type ImpactId, type PhenomenonId, type Severity } from "@/lib/domain";
import { parseNumber } from "@/lib/format";
import type { Incident, Zone } from "@/lib/types";
import { useApp } from "./app";
import { ImpactIcon } from "./icons";
import { Button, Chips, Choice, Dialog, Field, PriorityBadge, SeverityBars, Toggle, cx, useAction } from "./ui";

const PortMap = dynamic(() => import("./map"), { ssr: false, loading: () => <div className="h-56 animate-pulse bg-sunken" /> });

export function ImpactGrid({ value, onChange }: { value: ImpactId | null; onChange: (i: ImpactId) => void }) {
  return (
    <div role="radiogroup" aria-label="Tipus d'impacte" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {IMPACT_IDS.map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} onClick={() => onChange(i)} className={cx("flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2 text-left leading-tight font-medium", value === i ? "border-brand bg-brand-soft text-brand ring-1 ring-brand" : "border-line hover:bg-sunken")}><ImpactIcon id={i} size={19} className="shrink-0" />{IMPACTS[i].label}</button>
      ))}
    </div>
  );
}
export function ZoneSelect({ id, value, onChange, empty }: { id: string; value: string; onChange: (v: string) => void; empty?: string }) {
  const { zones } = useApp();
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty ?? "Tria una zona"}</option>
      {(["port", "ciutat"] as const).map((a) => <optgroup key={a} label={AREAS[a]}>{zones.filter((z) => z.area === a).map((z) => <option key={z._id} value={z._id}>{z.name}</option>)}</optgroup>)}
    </select>
  );
}
function closest(zones: Zone<string>[], lat: number, lon: number) {
  return [...zones].sort((a, b) => Math.hypot(a.lat - lat, (a.lon - lon) * 0.753) - Math.hypot(b.lat - lat, (b.lon - lon) * 0.753))[0];
}

/** Alta des del tauler: també per a trucades i correus, perquè tot acabi al mateix lloc. */
export function NewIncidentDialog({ preset, onClose }: { preset: { lat?: number; lon?: number }; onClose: () => void }) {
  const { zones, activeEvent, can } = useApp();
  const router = useRouter();
  const { busy, run } = useAction();
  const first = preset.lat != null && preset.lon != null ? { lat: preset.lat, lon: preset.lon } : null;
  const [channel, setChannel] = useState<"intern" | "telefon" | "correu">("intern");
  const [impact, setImpact] = useState<ImpactId | null>(null);
  const [pick, setPick] = useState(first);
  const [zoneId, setZone] = useState(first ? closest(zones, first.lat, first.lon)._id : "");
  const [place, setPlace] = useState(""), [description, setDesc] = useState("");
  const [danger, setDanger] = useState(false), [blocks, setBlocks] = useState(false);
  const [name, setName] = useState(""), [contact, setContact] = useState("");
  const [phenomenon, setPh] = useState<PhenomenonId | "">(activeEvent?.phenomenon ?? "");
  const [photos, setPhotos] = useState<File[]>([]);
  const zone = zones.find((z) => z._id === zoneId);
  const prio = impact && zone ? priorityOf({ severity: initialSeverity(impact, danger, blocks), criticality: zone.criticality, danger, blocks }) : null;
  const submit = () => run(async () => {
    const r = await api<{ _id: string; duplicates: string[] }>("/api/incidents", {
      body: { channel, report: { impact, zoneId, lat: pick?.lat, lon: pick?.lon, place, description, danger, blocks, phenomenon: phenomenon || null, reporter: { kind: channel === "intern" ? "apt" : "ciutadania", name, contact } } },
    });
    if (photos.length) { const f = new FormData(); for (const p of photos) f.append("photos", await shrink(p)); await api(`/api/incidents/${r._id}/photos`, { form: f }); }
    onClose(); router.push(`/incidencies/${r._id}`);
  }, "Incidència registrada");
  return (
    <Dialog open wide onClose={onClose} title="Nova incidència" footer={<>{prio && <span className="mr-auto flex items-center gap-2 text-muted">Prioritat prevista <PriorityBadge p={prio} long /></span>}<Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={!impact || !zoneId} onClick={submit}><Send size={16} />Registra</Button></>}>
      <div className="grid gap-2"><span className="font-semibold">Com ha arribat?</span><Choice label="Canal" cols="grid-cols-3" value={channel} onChange={setChannel} options={[{ v: "intern", label: "Ho he vist jo" }, { v: "telefon", label: "Per telèfon" }, { v: "correu", label: "Per correu" }]} /></div>
      <div className="grid gap-2"><span className="font-semibold">Què ha passat?</span><ImpactGrid value={impact} onChange={setImpact} /></div>
      <div className="grid gap-3">
        <Field label="On?" hint="Tria la zona o toca el punt exacte al mapa.">{(id) => <ZoneSelect id={id} value={zoneId} onChange={(v) => { setZone(v); const z = zones.find((x) => x._id === v); setPick(z ? { lat: z.lat, lon: z.lon } : null); }} />}</Field>
        <PortMap label="Tria el punt al mapa" className="h-56 overflow-hidden rounded-xl border border-line" pick={pick} onPick={(lat, lon) => { setPick({ lat, lon }); setZone(closest(zones, lat, lon)._id); }} zoom={14} center={first ? [first.lat, first.lon] : undefined} />
        <Field label="Referència del lloc" optional>{(id) => <input id={id} className="field" maxLength={160} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Davant de la nau 4" />}</Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2"><Toggle checked={danger} onChange={setDanger} label="Hi ha perill per a les persones" /><Toggle checked={blocks} onChange={setBlocks} label="Talla el pas o l'activitat" /></div>
      <Field label="Què cal saber?" optional>{(id) => <textarea id={id} className="field min-h-20" maxLength={2000} value={description} onChange={(e) => setDesc(e.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Causa">{(id) => <select id={id} className="field" value={phenomenon} onChange={(e) => setPh(e.target.value as PhenomenonId | "")}><option value="">No se sap</option>{PHENOMENON_IDS.map((x) => <option key={x} value={x}>{PHENOMENA[x].label}</option>)}</select>}</Field>
        <div className="grid content-start gap-1.5"><span className="font-semibold">Fotos <span className="font-normal text-muted">(opcional)</span></span><PhotoPicker files={photos} onChange={setPhotos} /></div>
      </div>
      {channel !== "intern" && can("dadesPersonals") && <div className="grid gap-4 sm:grid-cols-2"><Field label="Nom de qui avisa" optional>{(id) => <input id={id} className="field" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field><Field label="Contacte" optional hint="S'esborra automàticament un temps després de tancar.">{(id) => <input id={id} className="field" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />}</Field></div>}
    </Dialog>
  );
}

export function PhotoPicker({ files, onChange, max = 3 }: { files: File[]; onChange: (f: File[]) => void; max?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {urls.map((u, i) => <span key={u} className="relative">{/* Vista prèvia local */}<img src={u} alt={`Foto ${i + 1}`} className="size-20 rounded-lg object-cover" /><button type="button" aria-label={`Treu la foto ${i + 1}`} onClick={() => onChange(files.filter((_, k) => k !== i))} className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-ink text-bg"><Trash2 size={14} /></button></span>)}
      {files.length < max && <Button onClick={() => ref.current?.click()} className={files.length ? "size-20 flex-col !px-2 text-[.8rem]" : ""}><Camera size={18} />{files.length ? "Més" : "Afegeix una foto"}</Button>}
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => { onChange([...files, ...(e.target.files ?? [])].slice(0, max)); e.target.value = ""; }} />
    </div>
  );
}

/** Validar i assignar en un sol pas. Surt omplert amb el que proposa el sistema. */
export function AssignDialog({ i, duplicates, onClose }: { i: Incident<string>; duplicates: { _id: string; title: string }[]; onClose: () => void }) {
  const { orgs, zone } = useApp();
  const { busy, run } = useAction();
  const first = i.status === "nova";
  const [impact, setImpact] = useState(i.impact), [orgId, setOrg] = useState<string>(i.orgId ?? IMPACTS[i.impact].org);
  const [severity, setSev] = useState<Severity>(i.severity), [danger, setDanger] = useState(i.danger), [blocks, setBlocks] = useState(i.blocks);
  const [partners, setPartners] = useState<string[]>(i.partners), [createOrder, setCreate] = useState(first), [note, setNote] = useState("");
  const prio = priorityOf({ severity, criticality: zone(i.zoneId)?.criticality ?? 1, danger, blocks });
  const patch = (body: unknown, ok: string) => run(async () => { await api(`/api/incidents/${i._id}`, { method: "PATCH", body }); onClose(); }, ok);
  return (
    <Dialog open wide onClose={onClose} title={first ? "Comprova i assigna" : "Canvia l'assignació"} footer={<><span className="mr-auto flex items-center gap-2 text-muted">Prioritat <PriorityBadge p={prio} long /></span><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} onClick={() => patch({ action: "assigna", orgId, severity, impact, danger, blocks, partners, createOrder, note }, "Incidència assignada")}>{first ? "Assigna" : "Desa"}</Button></>}>
      {duplicates.length > 0 && (
        <div className="grid gap-2 rounded-xl bg-warn-soft p-3.5">
          <p className="font-semibold">Podria ser la mateixa que una altra ja oberta</p>
          {duplicates.map((d) => <div key={d._id} className="flex flex-wrap items-center justify-between gap-2"><span><b className="font-semibold">{d._id}</b> {d.title}</span><Button size="sm" busy={busy} onClick={() => patch({ action: "fusiona", into: d._id }, `Fusionada amb ${d._id}`)}><GitMerge size={15} />És la mateixa</Button></div>)}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Què és?">{(id) => <select id={id} className="field" value={impact} onChange={(e) => { const v = e.target.value as ImpactId; setImpact(v); if (first) setOrg(IMPACTS[v].org); }}>{IMPACT_IDS.map((x) => <option key={x} value={x}>{IMPACTS[x].label}</option>)}</select>}</Field>
        <Field label="Qui se n'encarrega?">{(id) => <select id={id} className="field" value={orgId} onChange={(e) => setOrg(e.target.value)}>{orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}</select>}</Field>
      </div>
      <div className="grid gap-2"><span className="font-semibold">Severitat</span><Choice label="Severitat" cols="grid-cols-2 sm:grid-cols-5" value={severity} onChange={setSev} options={([1, 2, 3, 4, 5] as Severity[]).map((v) => ({ v, label: <span className="grid justify-items-start gap-0.5 text-[.93rem]"><SeverityBars v={v} /></span> }))} /></div>
      <div className="grid gap-2 sm:grid-cols-2"><Toggle checked={danger} onChange={setDanger} label="Perill per a les persones" /><Toggle checked={blocks} onChange={setBlocks} label="Talla el pas o l'activitat" /></div>
      <div className="grid gap-2"><span className="font-semibold">Qui més hi ha d'estar al cas? <span className="font-normal text-muted">(opcional)</span></span><Chips label="Equips que col·laboren" value={partners} onChange={setPartners} options={orgs.filter((o) => o._id !== orgId).map((o) => ({ v: o._id, label: o.short }))} /></div>
      {first && <Toggle checked={createOrder} onChange={setCreate} label="Crea l'ordre de treball" help="Amb els passos habituals per a aquest tipus d'impacte, a punt per a ROSMIMAN" />}
      <Field label="Nota per a l'equip" optional>{(id) => <input id={id} className="field" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
    </Dialog>
  );
}

export function ResolveDialog({ i, onClose }: { i: Incident<string>; onClose: () => void }) {
  const { busy, run } = useAction();
  const [resolution, setRes] = useState(""), [econType, setEcon] = useState<EconId>(i.blocks ? "interrupcio" : "danys"), [cost, setCost] = useState(""), [photos, setPhotos] = useState<File[]>([]);
  const submit = async () => {
    const n = parseNumber(cost);
    if (n !== null && !(n >= 0)) return run(async () => { throw new Error("El cost ha de ser un número"); });
    const ok = await run(async () => {
      if (photos.length) { const f = new FormData(); f.set("stage", "resolucio"); for (const p of photos) f.append("photos", await shrink(p)); await api(`/api/incidents/${i._id}/photos`, { form: f }); }
      await api(`/api/incidents/${i._id}`, { method: "PATCH", body: { action: "resol", resolution, econType, cost: n } });
    }, "Incidència resolta");
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Marca com a resolta" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={resolution.trim().length < 3} onClick={submit}>Resolta</Button></>}>
      <Field label="Què s'ha fet?">{(id) => <textarea id={id} className="field min-h-24" maxLength={1500} value={resolution} onChange={(e) => setRes(e.target.value)} placeholder="Arbre retirat i passeig obert." />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Impacte econòmic">{(id) => <select id={id} className="field" value={econType} onChange={(e) => setEcon(e.target.value as EconId)}>{Object.entries(ECON_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>}</Field>
        {econType !== "cap" && <Field label="Cost aproximat (€)" optional hint="Ho demana el registre de Puertos del Estado.">{(id) => <input id={id} className="field tnum" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="1.200" />}</Field>}
      </div>
      <div className="grid gap-1.5"><span className="font-semibold">Foto del resultat <span className="font-normal text-muted">(opcional)</span></span><PhotoPicker files={photos} onChange={setPhotos} /></div>
    </Dialog>
  );
}
/** Diàleg curt amb un sol camp: descartar, reobrir... */
export function ReasonDialog({ title, label, cta, onSubmit, onClose, danger }: { title: string; label: string; cta: string; danger?: boolean; onSubmit: (reason: string) => Promise<unknown>; onClose: () => void }) {
  const [v, set] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog open onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant={danger ? "danger" : "primary"} busy={busy} disabled={v.trim().length < 3} onClick={async () => { if (await run(() => onSubmit(v.trim()))) onClose(); }}>{cta}</Button></>}>
      <Field label={label}>{(id) => <textarea id={id} className="field min-h-24" maxLength={500} value={v} onChange={(e) => set(e.target.value)} />}</Field>
    </Dialog>
  );
}
