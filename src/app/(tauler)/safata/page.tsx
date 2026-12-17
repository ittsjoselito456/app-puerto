"use client";
import { Check, FileUp, FlaskConical, GitMerge, Inbox, Pencil, Plug, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { ImpactIcon } from "@/components/icons";
import { ZoneSelect } from "@/components/incident-forms";
import { Button, Dialog, Empty, Field, Loading, Pill, Section, SeverityBars, Toggle, cx, useAction } from "@/components/ui";
import { api, shrink, useApi } from "@/lib/client";
import { CHANNELS, IMPACTS, IMPACT_IDS, PHENOMENA, SEVERITIES, type ImpactId, type Severity } from "@/lib/domain";
import { fileSize, fmtDateTime, num, plural, since } from "@/lib/format";
import type { ApiKey, InboxItem, IngestDocument } from "@/lib/types";

interface Data { items: InboxItem<string>[]; documents: IngestDocument<string>[]; agents: ApiKey<string>[] }
const DOC: Record<IngestDocument["status"], { label: string; cls: string }> = {
  pendent: { label: "Espera un agent", cls: "bg-brand-soft text-brand" }, en_proces: { label: "Processant", cls: "bg-warn-soft text-warn" },
  processat: { label: "Llegit", cls: "bg-ok-soft text-ok" }, error: { label: "Error", cls: "bg-stop-soft text-stop" },
};

export default function Safata() {
  const { data, error } = useApi<Data>("/api/inbox");
  const { now, can, demo } = useApp();
  const { busy, run } = useAction();
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  if (error?.status === 403) return <Empty title="Aquesta pantalla és per a l'equip de coordinació" />;
  if (!data) return <Loading rows={6} />;
  const pending = data.items.filter((i) => i.status === "pendent"), done = data.items.filter((i) => i.status !== "pendent");
  const online = data.agents.filter((a) => a.lastUsedAt);
  const upload = (files: FileList | null) => run(async () => {
    for (const x of [...(files ?? [])]) { const f = new FormData(); f.set("file", await shrink(x, 2400)); await api("/api/documents", { form: f }); }
  }, "Document a la cua");

  return (
    <>
      <PageTitle title="Safata d'IA" sub="Els fills (agents) llegeixen trucades, correus i fotos. La barrera valida, el pare decideix els casos clars i aquí només arriben els dubtosos." />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
        <div className="grid min-w-0 gap-4">
          {pending.length ? pending.map((i) => <Review key={i._id} i={i} />) : (
            <div className="card"><Empty icon={<Inbox size={32} />} title="No hi ha cap informe per revisar">
              <p>{online.length ? "Quan un agent n'enviï un, sortirà aquí amb les dades ja extretes." : demo ? "Encara no hi ha cap agent connectat. Pots veure com funcionarà amb un informe d'exemple." : "Encara no hi ha cap agent connectat."}</p>
              {demo && <Button className="mt-4" busy={busy} onClick={() => run(() => api("/api/inbox/example", { method: "POST" }))}><FlaskConical size={17} />Prova-ho amb un exemple</Button>}
            </Empty></div>
          )}
          {done.length > 0 && (
            <Section title="Revisats" pad={false}>
              <ul className="border-t border-line">
                {done.slice(0, 20).map((i) => (
                  <li key={i._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-2.5 last:border-0">
                    <Pill className={i.status === "acceptada" ? "bg-ok-soft text-ok" : undefined}>{i.status === "acceptada" ? (i.reviewedBy === "Embat (pare)" ? "Decidit pel pare" : "Acceptat") : "Rebutjat"}</Pill>
                    <span className="min-w-40 flex-1">{i.payload.title}</span>
                    <span className="text-[.87rem] text-muted">{i.reviewedBy}{i.reviewedAt && `, ${fmtDateTime(i.reviewedAt)}`}</span>
                    {i.incidentId && <Link href={`/incidencies/${i.incidentId}`} className="font-semibold text-brand underline underline-offset-3">{i.incidentId}</Link>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <Section title="Puja un informe">
            <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }} className={cx("grid justify-items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center", over ? "border-brand bg-brand-soft" : "border-line")}>
              <FileUp size={28} className="text-brand" aria-hidden /><p>Arrossega aquí un PDF, una foto, un correu o un Excel</p>
              <Button variant="brand" busy={busy} onClick={() => file.current?.click()}>Tria un fitxer</Button>
              <input ref={file} type="file" multiple hidden accept=".pdf,.docx,.xlsx,.csv,.txt,.eml,.json,.md,image/*" onChange={async (e) => { await upload(e.target.files); if (file.current) file.current.value = ""; }} />
            </div>
            {data.documents.length > 0 && (
              <ul className="mt-4 grid gap-2">
                {data.documents.slice(0, 12).map((d) => (
                  <li key={d._id} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1"><a href={`/api/files/${d.fileId}`} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline">{d.name}</a><span className="block text-[.87rem] text-muted">{fileSize(d.size)} · {since(d.at, now)}{d.results > 0 && ` · ${plural(d.results, "impacte trobat", "impactes trobats")}`}{d.error && ` · ${d.error}`}</span></span>
                    <Pill className={DOC[d.status].cls}>{DOC[d.status].label}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Agents connectats">
            {data.agents.length ? (
              <ul className="grid gap-2">{data.agents.map((a) => <li key={a._id} className="flex items-center justify-between gap-3"><span className="font-medium">{a.name}</span><span className="text-[.87rem] text-muted">{a.lastUsedAt ? `Actiu ${since(a.lastUsedAt, now)}` : "Encara no s'ha connectat"}</span></li>)}</ul>
            ) : <p className="flex gap-2.5 text-muted"><Plug size={18} className="mt-0.5 shrink-0" aria-hidden />Encara no n'hi ha cap. {can("configura") ? "Crea una clau a Configuració i passa-la a l'equip tècnic." : "Administració pot crear les claus d'accés a Configuració."}</p>}
          </Section>
        </div>
      </div>
    </>
  );
}

function Review({ i }: { i: InboxItem<string> }) {
  const { zone, now } = useApp();
  const { busy, run } = useAction();
  const [edit, setEdit] = useState(false);
  const p = i.payload, pr = i.proposal, v = i.validation;
  const send = (body: unknown, ok: string) => run(() => api(`/api/inbox/${i._id}`, { body }), ok);
  const similar = i.similar ?? i.duplicates.map((id) => ({ id, sim: null }));
  const pct = (sim: number | null) => (sim == null ? "sense text per comparar" : `${Math.round(sim * 100)} % semblant`);
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <Pill className="bg-brand-soft text-brand">{i.agent}</Pill><Pill className={i.confidence >= 0.8 ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}>{num(i.confidence * 100)} % de confiança</Pill>
        {i.channel && <Pill>{CHANNELS[i.channel]}</Pill>}{v && !v.ok && <Pill className="bg-stop-soft text-stop">No ha passat la validació</Pill>}{i.example && <Pill>Exemple</Pill>}
        <span className="ml-auto text-[.87rem] text-muted">{since(i.createdAt, now)}</span>
      </header>
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 className="flex items-start gap-2.5 text-[1.3rem]"><ImpactIcon id={p.impact} size={22} className="mt-0.5 shrink-0 text-brand" />{p.title}</h2>
          <p className="mt-2">{p.description}</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            {([["Zona", zone(p.zoneId)?.name], ["Lloc", p.place], ["Severitat", p.severity && <SeverityBars v={p.severity} />], ["Causa", p.phenomenon && PHENOMENA[p.phenomenon].label], ["Quan", p.occurredAt && fmtDateTime(p.occurredAt)], ["Afecta", [p.danger && "Perill per a les persones", p.blocks && "Talla l'activitat"].filter(Boolean).join(", ") || "No diu cap perill"]] as const).map(([k, val]) => (
              <div key={k}><dt className="text-[.87rem] text-muted">{k}</dt><dd className={cx("font-medium", !val && "text-warn")}>{val || "No ho diu"}</dd></div>
            ))}
          </dl>
          {(i.receivedAt || (i.sources?.length ?? 0) > 0) && <p className="mt-3 text-[.87rem] text-muted">{i.receivedAt && `Rebut pel canal: ${fmtDateTime(i.receivedAt)}. `}{i.sources?.length ? `Fonts: ${i.sources.join(", ")}` : ""}</p>}
        </div>
        <div className="min-w-0 rounded-xl bg-sunken p-4">
          <h3 className="mb-1.5 font-semibold">Text original</h3>
          <p className="max-h-52 overflow-y-auto whitespace-pre-line">{i.rawText || <span className="text-muted">L'agent no n'ha enviat cap.</span>}</p>
          {i.photos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{i.photos.map((f) => <a key={f} href={`/api/files/${f}`} target="_blank" rel="noreferrer"><img src={`/api/files/${f}`} alt="Foto adjunta a l'informe" className="size-20 rounded-lg object-cover" /></a>)}</div>}
        </div>
      </div>
      {v && !v.ok && (
        <div className="mx-5 mb-4 rounded-lg bg-stop-soft px-3 py-2.5 text-stop">
          <p className="font-semibold">La barrera l'ha tornat al fill {v.attempts - 1} {v.attempts - 1 === 1 ? "vegada" : "vegades"} i continua sense ser vàlid. Només s'hi ha conservat el que sí que ho era.</p>
          <ul className="mt-1 list-disc pl-5">{v.issues.slice(0, 6).map((x, k) => <li key={k}><code>{x.path || "cos"}</code>: {x.message}</li>)}</ul>
        </div>
      )}
      {pr && (
        <div className={cx("mx-5 mb-4 rounded-lg px-3 py-2.5", pr.action === "revisar" ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand")}>
          <p className="font-semibold">{pr.action === "nou" ? "El pare proposa crear un impacte nou." : pr.action === "fusiona" ? `El pare proposa fusionar-lo amb ${pr.into}: és el mateix avís.` : "El pare no ho pot decidir sol:"}</p>
          {pr.reasons.length > 0 && <ul className="list-disc pl-5">{pr.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        </div>
      )}
      {similar.length > 0 && (
        <div className="mx-5 mb-4 grid gap-1.5">
          <p className="font-semibold">Avisos oberts del mateix tipus a la zona</p>
          {similar.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
              <span><Link href={`/incidencies/${d.id}`} className="font-semibold underline underline-offset-3">{d.id}</Link> <span className="text-muted">{pct(d.sim)}</span></span>
              {p.zoneId && <Button size="sm" busy={busy} onClick={() => send({ action: "accepta", mergeInto: d.id }, `Afegit a ${d.id}`)}><GitMerge size={15} />És el mateix: fusiona</Button>}
            </div>
          ))}
        </div>
      )}
      {i.missing.length > 0 && <p className="mx-5 mb-4 rounded-lg bg-warn-soft px-3 py-2.5 text-warn">Falta: {i.missing.join(", ")}.</p>}
      <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">
        <Button variant="danger" busy={busy} onClick={() => send({ action: "rebutja" }, "Informe rebutjat")}><X size={17} />Rebutja</Button>
        <Button onClick={() => setEdit(true)}><Pencil size={16} />Corregeix</Button>
        <Button variant="primary" busy={busy} disabled={!p.zoneId} title={p.zoneId ? undefined : "Cal triar la zona amb «Corregeix»"} onClick={() => send({ action: "accepta" }, "Incidència creada")}><Check size={17} />{similar.length ? "Accepta com a impacte nou" : "Accepta"}</Button>
      </footer>
      {edit && <EditDialog i={i} onClose={() => setEdit(false)} />}
    </article>
  );
}
function EditDialog({ i, onClose }: { i: InboxItem<string>; onClose: () => void }) {
  const { busy, run } = useAction();
  const p = i.payload;
  const [title, setTitle] = useState(p.title), [description, setDesc] = useState(p.description), [impact, setImpact] = useState<ImpactId>(p.impact), [zoneId, setZone] = useState(p.zoneId ?? "");
  const [severity, setSev] = useState<Severity>(p.severity ?? 3), [danger, setDanger] = useState(p.danger), [blocks, setBlocks] = useState(p.blocks);
  const save = async () => { if (await run(() => api(`/api/inbox/${i._id}`, { body: { action: "accepta", edit: { title, description, impact, zoneId, severity, danger, blocks } } }), "Incidència creada")) onClose(); };
  return (
    <Dialog open wide onClose={onClose} title="Corregeix i accepta" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={!zoneId} onClick={save}>Accepta amb els canvis</Button></>}>
      <Field label="Títol">{(id) => <input id={id} className="field" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Descripció">{(id) => <textarea id={id} className="field min-h-24" maxLength={2000} value={description} onChange={(e) => setDesc(e.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Tipus">{(id) => <select id={id} className="field" value={impact} onChange={(e) => setImpact(e.target.value as ImpactId)}>{IMPACT_IDS.map((x) => <option key={x} value={x}>{IMPACTS[x].label}</option>)}</select>}</Field>
        <Field label="Zona">{(id) => <ZoneSelect id={id} value={zoneId} onChange={setZone} />}</Field>
        <Field label="Severitat">{(id) => <select id={id} className="field" value={severity} onChange={(e) => setSev(Number(e.target.value) as Severity)}>{([1, 2, 3, 4, 5] as Severity[]).map((x) => <option key={x} value={x}>{SEVERITIES[x].label}</option>)}</select>}</Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2"><Toggle checked={danger} onChange={setDanger} label="Perill per a les persones" /><Toggle checked={blocks} onChange={setBlocks} label="Talla el pas o l'activitat" /></div>
    </Dialog>
  );
}
