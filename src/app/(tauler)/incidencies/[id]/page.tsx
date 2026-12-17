"use client";
import { ArrowLeft, Camera, Check, ClipboardPlus, GitMerge, History, Megaphone, Play, RadioTower, RotateCcw, Sparkles, Thermometer, Users, XCircle } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { useApp } from "@/components/app";
import { Deadline, mayAct } from "@/components/deadline";
import { ImpactIcon, PhenomenonIcon } from "@/components/icons";
import { AssignDialog, ReasonDialog, ResolveDialog } from "@/components/incident-forms";
import { NoticeCard, NoticeDialog } from "@/components/notices";
import { NewOrderDialog, OrderCard } from "@/components/orders";
import { Button, Empty, LevelBadge, Loading, PriorityBadge, Section, SeverityBars, StatusBadge, cx, useAction } from "@/components/ui";
import { api, shrink, useApi } from "@/lib/client";
import { CHANNELS, ECON_TYPES, IMPACTS, PHENOMENA, REPORTERS, STATUSES, type LevelId, type PhenomenonId, type StatusId, type ThresholdId } from "@/lib/domain";
import { duration, eur, fmtDateTime, num } from "@/lib/format";
import type { Change, Incident, Notice, WorkOrder } from "@/lib/types";

const PortMap = dynamic(() => import("@/components/map"), { ssr: false, loading: () => <div className="h-64 animate-pulse bg-sunken" /> });
interface Detail {
  incident: Incident<string>; orders: WorkOrder<string>[]; notices: Notice<string>[]; changes: Change<string>[];
  duplicates: { _id: string; title: string; createdAt: string; status: StatusId }[];
  /** Possibles duplicats que el pare no ha pogut decidir (similitud entre 0,7 i 0,9, o sense text). */
  review: { id: string; sim: number | null; title?: string; createdAt?: string; status?: StatusId }[];
  events: { _id: string; name: string; phenomenon: PhenomenonId; start: string; end: string | null }[];
  alerts: { _id: string; phenomenon: ThresholdId; level: LevelId; status: string; peak: { metric: string; value: number; unit: string; sensorId: string } }[];
}
const FIELD: Record<string, string> = { status: "Estat", orgId: "Responsable", severity: "Severitat", priority: "Prioritat", impact: "Tipus", danger: "Perill", blocks: "Talla l'activitat", eventId: "Episodi", phenomenon: "Fenomen", zoneId: "Zona", title: "Títol", description: "Descripció", place: "Lloc", partners: "Col·laboradors", resolution: "Resolució", econ: "Impacte econòmic", review: "Pendent de revisar", mergedInto: "Fusionada amb" };
const FLOW: StatusId[] = ["nova", "validada", "en_curs", "resolta", "tancada"];
const Item = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="min-w-0"><dt className="text-[.87rem] text-muted">{k}</dt><dd className="mt-0.5 font-medium break-words">{children}</dd></div>
);

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<Detail>(`/api/incidents/${id}`);
  const { can, zone, org, orgs, user } = useApp();
  const { busy, run } = useAction();
  const [dlg, setDlg] = useState<"assign" | "resolve" | "discard" | "reopen" | "order" | "notice" | null>(null);
  const [note, setNote] = useState("");
  const [pub, setPub] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  if (error?.status === 404) return <Empty title="No s'ha trobat aquesta incidència"><Link href="/incidencies" className="font-semibold text-brand underline">Torna a la llista</Link></Empty>;
  if (!data) return <Loading rows={7} />;

  const i = data.incident, z = zone(i.zoneId);
  const [lon, lat] = i.loc.coordinates;
  const url = `/api/incidents/${i._id}`;
  const act = (body: unknown, ok: string) => run(() => api(url, { method: "PATCH", body }), ok);
  const close = () => setDlg(null);
  const at: Partial<Record<StatusId, string | null>> = { nova: i.createdAt, validada: i.ackAt, en_curs: i.startedAt, resolta: i.resolvedAt, tancada: i.closedAt };
  const step = FLOW.indexOf(i.status);

  // Una sola acció principal per estat: sempre queda clar què toca fer
  let next: { title: string; text: string; button: ReactNode } | null = null;
  if (i.status === "nova" && can("gestiona")) {
    next = { title: "Comprova i assigna", text: "Revisa que és correcta i tria qui se n'encarrega.", button: <Button variant="primary" size="lg" onClick={() => setDlg("assign")}><Check size={19} />Comprova i assigna</Button> };
  } else if (i.status === "validada" && mayAct(i, user)) {
    next = { title: `Pendent de ${org(i.orgId)?.name}`, text: "Quan l'equip hi comenci a treballar, marca-ho.", button: <Button variant="primary" size="lg" busy={busy} onClick={() => act({ action: "inicia" }, "Actuació iniciada")}><Play size={19} />Comença l'actuació</Button> };
  } else if (i.status === "en_curs" && mayAct(i, user)) {
    next = { title: `${org(i.orgId)?.name} hi treballa`, text: "Quan estigui arreglat, explica breument què s'ha fet.", button: <Button variant="primary" size="lg" onClick={() => setDlg("resolve")}><Check size={19} />Marca com a resolta</Button> };
  } else if (i.status === "resolta" && can("gestiona")) {
    next = { title: "Comprova el resultat", text: i.resolution, button: <Button variant="primary" size="lg" busy={busy} onClick={() => act({ action: "tanca" }, "Incidència tancada")}><Check size={19} />Tot correcte, tanca</Button> };
  }
  const addPhotos = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    await run(async () => {
      const f = new FormData();
      f.set("stage", i.status === "nova" || i.status === "validada" ? "inicial" : "resolucio");
      for (const x of files) f.append("photos", await shrink(x));
      await api(`${url}/photos`, { form: f });
    }, "Foto afegida");
  };

  return (
    <div className="grid gap-4">
      <div>
        <Link href="/incidencies" className="inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft size={16} />Incidències</Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5"><PriorityBadge p={i.priority} long /><StatusBadge s={i.status} /><span className="tnum text-muted">{i._id}</span><Deadline i={i} /></div>
        <h1 className="mt-2 flex items-start gap-3 text-[1.85rem]"><ImpactIcon id={i.impact} size={28} className="mt-0.5 shrink-0 text-brand" />{i.title}</h1>
      </div>

      {i.mergedInto && <p className="card p-4">Aquest avís es va fusionar amb <Link className="font-semibold text-brand underline" href={`/incidencies/${i.mergedInto}`}>{i.mergedInto}</Link>.</p>}
      {i.status !== "descartada" && (
        <ol className="card grid grid-cols-5 overflow-hidden" aria-label="Progrés">
          {FLOW.map((s, k) => {
            const done = k < step || i.status === "tancada", on = k === step && i.status !== "tancada";
            return (
              <li key={s} aria-current={on ? "step" : undefined} className={cx("border-r border-line px-1.5 py-2.5 text-center last:border-0 sm:px-4 sm:text-left", on && "bg-brand text-surface", done && "bg-ok-soft")}>
                <span className="flex items-center justify-center gap-1.5 font-semibold max-sm:text-[.8rem] sm:justify-start">{done && <Check size={15} className="shrink-0 text-ok max-sm:hidden" aria-hidden />}{STATUSES[s].label}</span>
                <span className={cx("tnum hidden text-[.87rem] sm:block", on ? "opacity-85" : "text-muted")}>{at[s] ? fmtDateTime(at[s]!) : "Pendent"}</span>
              </li>
            );
          })}
        </ol>
      )}
      {next && (
        <section className="flex flex-wrap items-center gap-4 rounded-xl border border-accent bg-accent-soft p-4 sm:p-5">
          <div className="min-w-56 flex-1"><h2 className="text-[1.2rem]">{next.title}</h2><p className="mt-0.5">{next.text}</p></div>{next.button}
        </section>
      )}
      {data.review.length > 0 && (
        <section className="grid gap-2 rounded-xl border border-warn bg-warn-soft p-4">
          <h2 className="text-[1.07rem]">El pare no pot decidir si és un avís repetit</h2>
          <p className="text-[.93rem]">És del mateix tipus, de la mateixa zona i de les mateixes hores, però el text no coincideix prou per fusionar-lo sol.</p>
          {data.review.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/incidencies/${d.id}`} className="underline underline-offset-3"><b className="font-semibold">{d.id}</b> {d.title}{d.createdAt && `, ${fmtDateTime(d.createdAt)}`} <span className="text-muted">({d.sim == null ? "sense text per comparar" : `${Math.round(d.sim * 100)} % semblant`})</span></Link>
              {can("gestiona") && ["nova", "validada"].includes(i.status) && <Button size="sm" busy={busy} onClick={() => act({ action: "fusiona", into: d.id }, `Fusionada amb ${d.id}`)}><GitMerge size={15} />És el mateix: fusiona</Button>}
            </div>
          ))}
          {can("gestiona") && <div><Button size="sm" busy={busy} onClick={() => act({ action: "no_duplicat" }, "Es manté com a impacte nou")}>No, és un impacte diferent</Button></div>}
        </section>
      )}
      {i.review?.event && (
        <section className="grid gap-2 rounded-xl border border-warn bg-warn-soft p-4">
          <h2 className="text-[1.07rem]">Episodi per revisar</h2>
          <p className="text-[.93rem]">{i.review.event.reason}.</p>
          {can("gestiona") && <div className="flex flex-wrap gap-2">
            {data.events.map((e) => <Button key={e._id} size="sm" busy={busy} onClick={() => act({ action: "confirma_episodi", eventId: e._id }, `Episodi ${e._id}`)}><PhenomenonIcon id={e.phenomenon} size={15} />{e.name}</Button>)}
            <Button size="sm" busy={busy} onClick={() => act({ action: "confirma_episodi", eventId: null }, "Sense episodi")}>Cap d'aquests</Button>
          </div>}
        </section>
      )}
      {data.duplicates.filter((d) => !data.review.some((r) => r.id === d._id)).length > 0 && (
        <details className="rounded-xl bg-sunken p-4">
          <summary className="cursor-pointer font-semibold">Altres avisos del mateix tipus a prop</summary>
          <p className="mt-1 text-[.93rem] text-muted">El pare els ha considerat impactes diferents perquè el text s'hi assembla poc. Si són el mateix, es poden fusionar.</p>
          {data.duplicates.filter((d) => !data.review.some((r) => r.id === d._id)).map((d) => (
            <div key={d._id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Link href={`/incidencies/${d._id}`} className="underline underline-offset-3"><b className="font-semibold">{d._id}</b> {d.title}, {fmtDateTime(d.createdAt)}</Link>
              {["nova", "validada"].includes(i.status) && <Button size="sm" busy={busy} onClick={() => act({ action: "fusiona", into: d._id }, `Fusionada amb ${d._id}`)}><GitMerge size={15} />Fusiona-les</Button>}
            </div>
          ))}
        </details>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Section title="Què se sap">
            <p className="text-[1.07rem] whitespace-pre-line">{i.description || <span className="text-muted">Qui ha avisat no ha deixat cap descripció.</span>}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {i.danger && <span className="rounded-md bg-stop-soft px-2.5 py-1 font-semibold text-stop">Perill per a les persones</span>}
              {i.blocks && <span className="rounded-md bg-warn-soft px-2.5 py-1 font-semibold text-warn">Talla el pas o l'activitat</span>}
              {i.confirmations > 0 && <span className="inline-flex items-center gap-1.5 rounded-md bg-sunken px-2.5 py-1 font-semibold"><Users size={16} />{i.confirmations === 1 ? "Una persona més ho ha vist" : `${i.confirmations} persones més ho han vist`}</span>}
              {i.ai && <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-soft px-2.5 py-1 font-semibold text-brand"><Sparkles size={16} />{i.ai.agent}, {num(i.ai.confidence * 100)} % de confiança</span>}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
              <Item k="Severitat"><SeverityBars v={i.severity} /></Item>
              <Item k="Tipus">{IMPACTS[i.impact].label}</Item>
              <Item k="Causa">{i.phenomenon ? <span className="inline-flex items-center gap-1.5"><PhenomenonIcon id={i.phenomenon} size={16} />{PHENOMENA[i.phenomenon].label}</span> : "No se sap"}</Item>
              <Item k="Responsable">{org(i.orgId)?.name ?? "Sense assignar"}</Item>
              <Item k="Hi col·laboren">{i.partners.map((x) => org(x)?.short).join(", ") || "Ningú més"}</Item>
              <Item k="Episodi">{i.eventId ? <Link href={`/episodis/${i.eventId}`} className="text-brand underline underline-offset-3">{i.eventId}</Link> : "Cap"}</Item>
              <Item k="Ha avisat">{REPORTERS[i.reporter.kind]}{i.reporter.name && `, ${i.reporter.name}`}</Item>
              <Item k="Canal">{CHANNELS[i.channel]}</Item>
              <Item k="Contacte">{i.reporter.contact || (i.purgedAt ? "Esborrat per privacitat" : "No n'ha deixat")}</Item>
              {(i.ai?.sources?.length ?? 0) > 0 && <Item k="Fonts de l'agent">{i.ai!.sources!.join(", ")}</Item>}
              {i.workOrderId && <Item k="Ordre de treball">{i.workOrderId}{data.orders.find((o) => o._id === i.workOrderId)?.rosmiman.ref && ` · ROSMIMAN ${data.orders.find((o) => o._id === i.workOrderId)!.rosmiman.ref}`}</Item>}
              {i.resolvedAt && <>
                <Item k="Impacte econòmic">{ECON_TYPES[i.econ.type].label}</Item>
                <Item k="Cost">{i.econ.cost != null ? eur(i.econ.cost) : "Pendent"}</Item>
                <Item k="Temps fins a resoldre-la">{duration((+new Date(i.resolvedAt) - +new Date(i.createdAt)) / 60_000)}</Item>
              </>}
            </dl>
          </Section>

          <Section title="Ordre de treball" aside={can("gestiona") && !["tancada", "descartada"].includes(i.status) && !data.orders.some((o) => o.status !== "cancellada") && <Button size="sm" onClick={() => setDlg("order")}><ClipboardPlus size={16} />Crea-la</Button>}>
            {data.orders.length
              ? <div className="grid gap-3">{data.orders.map((o) => <OrderCard key={o._id} o={o} inline />)}</div>
              : <p className="text-muted">{i.status === "nova" ? "Es crearà una ordre quan s'assigni la incidència." : "Encara no hi ha cap ordre de treball."}</p>}
          </Section>

          <Section title="Seguiment">
            {can("actualitza") && (
              <form className="mb-5 grid gap-2" onSubmit={async (e) => { e.preventDefault(); if (note.trim() && (await act({ action: "nota", text: note, public: pub }, "Nota afegida"))) { setNote(""); setPub(false); } }}>
                <label htmlFor="nota" className="sr-only">Afegeix una nota</label>
                <textarea id="nota" className="field min-h-16" maxLength={1000} placeholder="Escriu una actualització per a tots els equips" value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex min-h-9 items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={pub} onChange={(e) => setPub(e.target.checked)} />La pot veure qui va avisar</label>
                  <Button type="submit" variant="brand" size="sm" busy={busy} disabled={!note.trim()}>Afegeix</Button>
                </div>
              </form>
            )}
            <ol className="relative ml-2 grid gap-4 border-l-2 border-line pl-5">
              {[...i.timeline].reverse().map((t, k) => (
                <li key={k} className="relative">
                  <i aria-hidden className={cx("absolute top-1.5 -left-[26px] size-2.5 rounded-full ring-4 ring-surface", t.kind === "estat" ? "bg-brand" : "bg-muted")} />
                  <p className={t.kind === "estat" ? "font-semibold" : ""}>{t.text}</p>
                  <p className="text-[.87rem] text-muted">{t.by} · {fmtDateTime(t.at)}{t.public && " · Visible per a qui va avisar"}</p>
                </li>
              ))}
            </ol>
          </Section>
          {data.changes.length > 0 && (
            <details className="card p-4">
              <summary className="flex cursor-pointer items-center gap-2 font-semibold"><History size={17} aria-hidden />Historial de canvis ({data.changes.length})</summary>
              <p className="mt-1 text-[.87rem] text-muted">Cada canvi guarda el valor d'abans: res no se sobreescriu sense deixar rastre.</p>
              <ul className="mt-3 grid gap-1.5 text-[.93rem]">
                {data.changes.map((c) => <li key={c._id}><span className="tnum text-muted">{fmtDateTime(c.at)}</span> · <b className="font-semibold">{c.by}</b>: {FIELD[c.field] ?? c.field} <span className="text-muted line-through">{c.from || "buit"}</span> → {c.to || "buit"}</li>)}
              </ul>
            </details>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <section className="card overflow-hidden">
            <PortMap key={i._id} label={`Ubicació: ${z?.name}`} className="h-64" zoom={16} center={[lat, lon]} pins={[{ id: i._id, lat, lon, priority: i.priority, status: i.status, title: i.title }]} />
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span><b className="font-semibold">{z?.name}</b>{i.place && <span className="block text-muted">{i.place}</span>}</span>
              <a className="shrink-0 font-semibold text-brand underline underline-offset-3" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`}>Obre el mapa</a>
            </div>
          </section>
          <Climate i={i} />
          {data.alerts.length > 0 && (
            <Section title="Ho havien previst els sensors">
              <ul className="grid gap-2">{data.alerts.map((a) => <li key={a._id} className="flex flex-wrap items-center gap-2"><RadioTower size={16} className="text-muted" aria-hidden /><Link href="/alertes" className="font-semibold underline underline-offset-3">{a._id}</Link><LevelBadge l={a.level} /><span className="text-muted">{PHENOMENA[a.phenomenon].label}, pic de {a.peak.value} {a.peak.unit}</span></li>)}</ul>
            </Section>
          )}
          <Section title="Fotos" aside={can("actualitza") && <>
            <Button size="sm" busy={busy} onClick={() => file.current?.click()}><Camera size={16} />Afegeix</Button>
            <input ref={file} type="file" accept="image/*" multiple hidden onChange={async (e) => { await addPhotos(e.target.files); if (file.current) file.current.value = ""; }} />
          </>}>
            {i.photos.length ? (
              <div className="grid grid-cols-2 gap-2">
                {i.photos.map((x) => (
                  <a key={x.id} href={`/api/files/${x.id}`} target="_blank" rel="noreferrer" className="relative block">
                    <img src={`/api/files/${x.id}`} alt={`Foto de ${x.by}, ${fmtDateTime(x.at)}`} loading="lazy" className="aspect-4/3 w-full rounded-lg object-cover" />
                    {x.stage === "resolucio" && <span className="absolute bottom-1.5 left-1.5 rounded bg-ok px-1.5 text-[.8rem] font-semibold text-surface">Resolució</span>}
                  </a>
                ))}
              </div>
            ) : <p className="text-muted">Encara no n'hi ha cap.</p>}
          </Section>
          {data.notices.length > 0 && <Section title="Avisos enviats"><div className="grid gap-2">{data.notices.map((n) => <NoticeCard key={n._id} n={n} />)}</div></Section>}
          <div className="grid gap-2">
            {can("comunica") && <Button onClick={() => setDlg("notice")}><Megaphone size={17} />Avisa altres equips</Button>}
            {can("gestiona") && ["validada", "en_curs"].includes(i.status) && <Button onClick={() => setDlg("assign")}>Canvia l'assignació</Button>}
            {can("gestiona") && ["resolta", "tancada", "descartada"].includes(i.status) && <Button onClick={() => setDlg("reopen")}><RotateCcw size={16} />Torna-la a obrir</Button>}
            {can("gestiona") && ["nova", "validada"].includes(i.status) && <Button variant="danger" onClick={() => setDlg("discard")}><XCircle size={17} />Descarta-la</Button>}
          </div>
        </div>
      </div>

      {dlg === "assign" && <AssignDialog i={i} duplicates={i.status === "nova" ? data.duplicates : []} onClose={close} />}
      {dlg === "resolve" && <ResolveDialog i={i} onClose={close} />}
      {dlg === "order" && <NewOrderDialog i={i} onClose={close} />}
      {dlg === "notice" && <NoticeDialog onClose={close} incidentId={i._id} eventId={i.eventId} title={i.title} to={[i.orgId, ...i.partners].filter((x): x is string => !!x && orgs.some((o) => o._id === x))} />}
      {dlg === "discard" && <ReasonDialog danger title="Descarta la incidència" label="Per què no procedeix?" cta="Descarta-la" onClose={close} onSubmit={(reason) => api(url, { method: "PATCH", body: { action: "descarta", reason } })} />}
      {dlg === "reopen" && <ReasonDialog title="Torna a obrir la incidència" label="Què ha passat?" cta="Obre-la" onClose={close} onSubmit={(reason) => api(url, { method: "PATCH", body: { action: "reobre", reason } })} />}
    </div>
  );
}

/** Pas 1 del pare: dades climàtiques de fonts fixes, cadascuna amb la seva font i hora. */
function Climate({ i }: { i: Incident<string> }) {
  const c = i.climate;
  if (c === undefined || (!c && i.status === "descartada")) return null; // incidències d'abans del mòdul d'IA, o fusionades
  return (
    <Section title="Dades climàtiques" aside={<span className="text-[.87rem] text-muted">APT → Puertos del Estado → LoRa</span>}>
      {!c ? <p className="text-muted">El pare les està buscant.</p> : <>
        {c.values.length ? (
          <ul className="grid gap-1.5">{c.values.map((v) => <li key={v.param} className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="inline-flex items-center gap-1.5"><Thermometer size={15} className="text-muted" aria-hidden />{v.label}</span><span><b className="tnum font-semibold">{v.value}{v.unit && ` ${v.unit}`}</b> <span className="text-[.87rem] text-muted">{v.source}{v.source === "LoRa" && ` · ${v.sourceId}`} · {fmtDateTime(v.at)}</span></span></li>)}</ul>
        ) : <p className="text-muted">Cap font fixa té mesures del lloc i l'hora de l'impacte ({fmtDateTime(c.at)}).</p>}
        {c.missing.length > 0 && c.values.length > 0 && <p className="mt-2 text-[.87rem] text-muted">Sense dades: {c.missing.join(", ").toLowerCase()}.</p>}
        {Object.keys(c.reported).length > 0 && <p className="mt-2 text-[.87rem]">Segons l'avís: {Object.entries(c.reported).map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
      </>}
    </Section>
  );
}
