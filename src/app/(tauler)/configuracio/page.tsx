"use client";
import { Copy, KeyRound, Printer, RotateCcw, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { PageTitle, useApp } from "@/components/app";
import { ZoneSelect } from "@/components/incident-forms";
import { Button, Chips, Choice, Dialog, Empty, Field, Loading, Pill, Section, Toggle, cx, useAction } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { LEVELS, PRIORITIES, ROLES, THRESHOLD_INFO, type LevelId, type PriorityId, type RoleId, type Settings, type ThresholdId } from "@/lib/domain";
import { duration, fmtDateTime, since } from "@/lib/format";
import { METRICS, METRIC_IDS, type MetricId } from "@/lib/lora";
import type { ApiKey, AuditEntry, Org, Sensor, User, Zone } from "@/lib/types";

interface Admin { users: User<string>[]; keys: ApiKey<string>[]; audit: AuditEntry<string>[]; smtp: boolean; webhook: boolean }
const TABS = [["general", "Terminis i llindars"], ["zones", "Zones i costos"], ["persones", "Persones i equips"], ["ia", "Agents d'IA"], ["sensors", "Sensors LoRa"], ["privacitat", "Privacitat i registre"]] as const;
type Tab = (typeof TABS)[number][0];

export default function Configuracio() {
  const { can, demo } = useApp();
  const { data } = useApi<Admin>(can("configura") ? "/api/admin" : null);
  const [tab, setTab] = useState<Tab>("general");
  useEffect(() => { const a = new URLSearchParams(location.search).get("apartat"); if (TABS.some(([id]) => id === a)) setTab(a as Tab); }, []);
  const { busy, run } = useAction();
  const [reset, setReset] = useState(false);
  if (!can("configura")) return <Empty title="Només Administració pot canviar la configuració" />;
  if (!data) return <Loading rows={6} />;
  return (
    <>
      <PageTitle title="Configuració">
        <Link href="/cartells" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 font-semibold hover:bg-sunken"><Printer size={17} />Cartells amb codi QR</Link>
        {demo && <Button onClick={() => setReset(true)}><RotateCcw size={16} />Reinicia la demostració</Button>}
      </PageTitle>
      <div role="tablist" aria-label="Apartats" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cx("min-h-11 border-b-[3px] px-3.5 font-semibold whitespace-nowrap", tab === id ? "border-accent" : "border-transparent text-muted hover:text-ink")}>{label}</button>)}
      </div>
      {tab === "general" && <General />}
      {tab === "zones" && <Zones />}
      {tab === "persones" && <People users={data.users} smtp={data.smtp} />}
      {tab === "ia" && <Agents keys={data.keys} webhook={data.webhook} />}
      {tab === "sensors" && <Sensors />}
      {tab === "privacitat" && <Privacy audit={data.audit} />}
      <Dialog open={reset} onClose={() => setReset(false)} title="Reinicia la demostració" footer={<><Button onClick={() => setReset(false)}>Cancel·la</Button><Button variant="danger" busy={busy} onClick={async () => { if (await run(() => api("/api/demo/reset", { method: "POST" }), "Demostració reiniciada")) setReset(false); }}>Esborra i torna a començar</Button></>}>
        <p>S'esborren totes les incidències, ordres, episodis, avisos i informes, també els que hàgiu creat vosaltres. Després es tornen a carregar les dades d'exemple.</p>
      </Dialog>
    </>
  );
}

function General() {
  const { settings } = useApp();
  const { busy, run } = useAction();
  const [s, set] = useState<Settings>(settings);
  const n = (v: string) => Number(v.replace(",", "."));
  const save = () => run(() => api("/api/settings", { method: "PATCH", body: { sla: s.sla, thresholds: s.thresholds, weatherMode: s.weatherMode } }), "Configuració desada");
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Terminis per prioritat">
        <p className="mb-3 text-muted">Temps màxim, en minuts. Passat aquest temps, la incidència surt marcada en vermell.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[30rem]"><thead><tr className="text-left text-muted"><th className="py-1 font-medium">Prioritat</th><th className="font-medium">Assignar-la</th><th className="font-medium">Resoldre-la</th></tr></thead><tbody>
          {(Object.keys(PRIORITIES) as PriorityId[]).map((p) => <tr key={p} className="border-t border-line"><th scope="row" className="py-2 pr-4 text-left font-semibold">{p} {PRIORITIES[p].label}</th>{(["ack", "resolve"] as const).map((k) => <td key={k} className="py-2 pr-4"><span className="flex items-center gap-2"><input aria-label={`${p}: minuts per ${k === "ack" ? "assignar" : "resoldre"}`} type="number" min={1} className="field tnum !w-28" value={s.sla[p][k]} onChange={(e) => set({ ...s, sla: { ...s.sla, [p]: { ...s.sla[p], [k]: Math.round(n(e.target.value)) } } })} /><span className="text-[.87rem] whitespace-nowrap text-muted">{duration(s.sla[p][k])}</span></span></td>)}</tr>)}
        </tbody></table></div>
      </Section>
      <Section title="Quan cal avisar segons la previsió">
        <p className="mb-3 text-muted">Valors de partida orientatius. Ajusteu-los amb els criteris del port.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[34rem]"><thead><tr className="text-left text-muted"><th className="py-1 font-medium">Variable</th>{Object.values(LEVELS).map((l) => <th key={l.label} className="font-medium">{l.label}</th>)}</tr></thead><tbody>
          {(Object.keys(THRESHOLD_INFO) as ThresholdId[]).map((k) => <tr key={k} className="border-t border-line"><th scope="row" className="py-2 pr-4 text-left font-semibold">{THRESHOLD_INFO[k].label} <span className="font-normal text-muted">({THRESHOLD_INFO[k].unit})</span></th>{[0, 1, 2].map((j) => <td key={j} className="py-2 pr-4"><input aria-label={`${THRESHOLD_INFO[k].label}: nivell ${Object.values(LEVELS)[j].label}`} type="number" step="0.1" className="field tnum !w-24" value={s.thresholds[k][j]} onChange={(e) => { const t = [...s.thresholds[k]] as [number, number, number]; t[j] = n(e.target.value); set({ ...s, thresholds: { ...s.thresholds, [k]: t } }); }} /></td>)}</tr>)}
        </tbody></table></div>
        <div className="mt-5 grid gap-2"><span className="font-semibold">Origen de la previsió</span><Choice label="Origen de la previsió" value={s.weatherMode} onChange={(weatherMode) => set({ ...s, weatherMode })} options={[{ v: "real", label: "En directe", help: "Open-Meteo, previsió real per a Tarragona" }, { v: "simulada", label: "Simulada", help: "Un temporal inventat, per fer demostracions" }]} /></div>
      </Section>
      <div><Button variant="primary" busy={busy} onClick={save}>Desa els canvis</Button></div>
    </div>
  );
}

function Zones() {
  const { zones, settings } = useApp();
  const { busy, run } = useAction();
  const [f, setF] = useState(String(Math.round(settings.limitedFactor * 100)));
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Cost d'inactivitat">
        <p className="mb-4 text-muted">El cost per hora de cada zona és un valor de partida inventat. Cal posar-hi el real perquè les xifres serveixin per decidir.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/settings", { method: "PATCH", body: { limitedFactor: Number(f) / 100 } }), "Desat"); }}><div className="w-72"><Field label="Activitat que es perd en una zona limitada (%)">{(id) => <input id={id} type="number" min={0} max={100} className="field tnum" value={f} onChange={(e) => setF(e.target.value)} />}</Field></div><Button type="submit" busy={busy}>Desa</Button></form>
      </Section>
      <Section title="Zones" pad={false}><ul className="border-t border-line">{zones.map((z) => <ZoneRow key={z._id} z={z} />)}</ul></Section>
    </div>
  );
}
function ZoneRow({ z }: { z: Zone<string> }) {
  const { busy, run } = useAction();
  const [cost, setCost] = useState(String(z.costHour)), [crit, setCrit] = useState<number>(z.criticality);
  const dirty = Number(cost) !== z.costHour || crit !== z.criticality;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 last:border-0">
      <span className="min-w-48 flex-1 font-semibold">{z.name}</span>
      <label className="flex items-center gap-2 text-muted">Importància<select className="field !w-auto" value={crit} onChange={(e) => setCrit(Number(e.target.value))}><option value={1}>Normal</option><option value={2}>Alta</option><option value={3}>Crítica</option></select></label>
      <label className="flex items-center gap-2 text-muted">€/h<input type="number" min={0} className="field tnum !w-28" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      <Button size="sm" variant={dirty ? "primary" : "plain"} disabled={!dirty} busy={busy} onClick={() => run(() => api(`/api/zones/${z._id}`, { method: "PATCH", body: { costHour: Number(cost), criticality: crit } }), "Zona desada")}>Desa</Button>
    </li>
  );
}

function People({ users, smtp }: { users: User<string>[]; smtp: boolean }) {
  const { orgs, org, user } = useApp();
  const { run } = useAction();
  const [add, setAdd] = useState(false), [edit, setEdit] = useState<Org | null>(null);
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Persones amb accés" pad={false} aside={<Button size="sm" variant="brand" onClick={() => setAdd(true)}><UserPlus size={16} />Afegeix algú</Button>}>
        <ul className="border-t border-line">{users.map((x) => (
          <li key={x._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 last:border-0">
            <span className="min-w-52 flex-1"><b className="font-semibold">{x.name}</b><span className="block text-[.87rem] text-muted">{x.email}</span></span><span className="text-[.93rem]">{ROLES[x.role].label}, {org(x.orgId)?.short}</span>{!x.active && <Pill>Sense accés</Pill>}
            {x._id !== user._id && <Button size="sm" onClick={() => run(() => api(`/api/users/${x._id}`, { method: "PATCH", body: { active: !x.active } }), x.active ? "Accés retirat" : "Accés activat")}>{x.active ? "Retira l'accés" : "Torna a donar accés"}</Button>}
          </li>
        ))}</ul>
      </Section>
      <Section title="Equips i entitats" pad={false}>
        {!smtp && <p className="mx-4 mb-3 rounded-lg bg-warn-soft p-3 text-warn">Els avisos surten al tauler, però encara no s'envien per correu. Per activar-ho, cal omplir les variables SMTP.</p>}
        <ul className="border-t border-line">{orgs.map((o) => <li key={o._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 last:border-0"><span className="min-w-52 flex-1"><b className="font-semibold">{o.name}</b><span className="block text-[.87rem] text-muted">{[o.email, o.phone].filter(Boolean).join(" · ") || "Sense contacte"}</span></span><Pill>{o.internal ? "Del port" : "Extern"}</Pill><Button size="sm" onClick={() => setEdit(o)}>Edita</Button></li>)}</ul>
      </Section>
      {add && <AddUser onClose={() => setAdd(false)} />}
      {edit && <EditOrg o={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
function AddUser({ onClose }: { onClose: () => void }) {
  const { orgs } = useApp();
  const { busy, run } = useAction();
  const [f, set] = useState({ name: "", email: "", role: "operatiu" as RoleId, orgId: "manteniment", password: "" });
  return (
    <Dialog open onClose={onClose} title="Dona accés a algú" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} onClick={async () => { if (await run(() => api("/api/users", { body: f }), "Accés creat")) onClose(); }}>Crea l'accés</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom">{(id) => <input id={id} className="field" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} />}</Field>
        <Field label="Correu">{(id) => <input id={id} type="email" autoComplete="off" className="field" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} />}</Field>
        <Field label="Què pot fer?" hint={ROLES[f.role].help}>{(id) => <select id={id} className="field" value={f.role} onChange={(e) => set({ ...f, role: e.target.value as RoleId })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>}</Field>
        <Field label="Equip">{(id) => <select id={id} className="field" value={f.orgId} onChange={(e) => set({ ...f, orgId: e.target.value })}>{orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}</select>}</Field>
      </div>
      <Field label="Contrasenya inicial" hint="Com a mínim, 10 caràcters.">{(id) => <input id={id} type="password" autoComplete="new-password" className="field" value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} />}</Field>
    </Dialog>
  );
}
function EditOrg({ o, onClose }: { o: Org; onClose: () => void }) {
  const { busy, run } = useAction();
  const [email, setEmail] = useState(o.email), [phone, setPhone] = useState(o.phone);
  return (
    <Dialog open onClose={onClose} title={o.name} footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} onClick={async () => { if (await run(() => api(`/api/orgs/${o._id}`, { method: "PATCH", body: { email, phone } }), "Contacte desat")) onClose(); }}>Desa</Button></>}>
      <Field label="Correu per als avisos" optional>{(id) => <input id={id} type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      <Field label="Telèfon" optional>{(id) => <input id={id} type="tel" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
    </Dialog>
  );
}

function Agents({ keys, webhook }: { keys: ApiKey<string>[]; webhook: boolean }) {
  const { settings, publicUrl } = useApp();
  const { busy, run } = useAction();
  const [name, setName] = useState(""), [secret, setSecret] = useState<string | null>(null), [drop, setDrop] = useState<ApiKey<string> | null>(null);
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Claus d'accés">
        <p className="mb-4 text-muted">Cada agent o assistent necessita la seva clau. Si deixa de fer-se servir, es pot revocar sense afectar la resta.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api<{ key: string }>("/api/keys", { body: { name } }); setSecret(r.key); setName(""); }); }}><div className="min-w-60 flex-1"><Field label="Nom de l'agent">{(id) => <input id={id} className="field" maxLength={60} placeholder="Lector d'informes" value={name} onChange={(e) => setName(e.target.value)} />}</Field></div><Button type="submit" variant="primary" busy={busy} disabled={name.trim().length < 2}><KeyRound size={17} />Crea la clau</Button></form>
        {keys.length > 0 && <ul className="mt-5 border-t border-line">{keys.map((k) => <li key={k._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-2.5"><span className="min-w-48 flex-1"><b className="font-semibold">{k.name}</b><span className="block text-[.87rem] text-muted"><code>{k.prefix}...</code> · {k.lastUsedAt ? `Últim ús: ${fmtDateTime(k.lastUsedAt)}, ${k.calls} peticions` : "Encara no s'ha fet servir"}</span></span>{k.revokedAt ? <Pill>Revocada</Pill> : <Button size="sm" variant="danger" onClick={() => setDrop(k)}>Revoca</Button>}</li>)}</ul>}
      </Section>
      <Section title="Per a l'equip tècnic">
        <dl className="grid gap-3">
          <Row k="Enviar informes"><code>POST {publicUrl}/api/v1/informes</code></Row><Row k="Documents per llegir"><code>GET {publicUrl}/api/v1/documents</code></Row>
          <Row k="Estat de les ordres de ROSMIMAN"><code>POST {publicUrl}/api/v1/rosmiman</code></Row>
          <Row k="Especificació OpenAPI"><a className="text-brand underline underline-offset-3" href="/api/v1/openapi.json" target="_blank">{publicUrl}/api/v1/openapi.json</a></Row><Row k="Avís automàtic en pujar un document">{webhook ? "Activat" : "Desactivat. S'activa amb la variable AI_WEBHOOK_URL."}</Row>
        </dl>
      </Section>
      <Section title="Qui té l'última paraula">
        <p className="mb-3 text-muted">La barrera torna al fill un informe no vàlid com a màxim dues vegades; si continua fallant, el revisa el SAC. Després, el pare completa el clima, busca repetits i l'agrupa en un episodi.</p>
        <Toggle checked={settings.aiAutoAccept} onChange={(aiAutoAccept) => run(() => api("/api/settings", { method: "PATCH", body: { aiAutoAccept } }), "Desat")} label="El pare decideix sol els casos clars" help={`Crea la incidència si l'agent té un ${Math.round(settings.aiMinConfidence * 100)} % de confiança o més i sap el tipus i la zona, i fusiona sol els avisos que coincideixen més d'un 90 %. Entre el 70 % i el 90 %, o amb dubtes, decideix el SAC. Si està desactivat, el pare només proposa i sempre decideix una persona.`} />
      </Section>
      <Dialog open={!!secret} onClose={() => setSecret(null)} title="Clau creada" footer={<Button variant="primary" onClick={() => setSecret(null)}>Ja l'he desada</Button>}>
        <p>Copia-la ara i passa-la a l'equip tècnic per un canal segur. No es tornarà a mostrar.</p>
        <div className="flex gap-2"><code className="field flex-1 break-all">{secret}</code><Button aria-label="Copia la clau" onClick={() => run(async () => { if (!navigator.clipboard) throw new Error("Selecciona la clau i copia-la a mà"); await navigator.clipboard.writeText(secret!); }, "Clau copiada")}><Copy size={17} /></Button></div>
      </Dialog>
      <Dialog open={!!drop} onClose={() => setDrop(null)} title={`Revoca la clau de ${drop?.name ?? ""}`} footer={<><Button onClick={() => setDrop(null)}>Cancel·la</Button><Button variant="danger" busy={busy} onClick={async () => { if (await run(() => api(`/api/keys/${drop!._id}`, { method: "DELETE" }), "Clau revocada")) setDrop(null); }}>Revoca-la</Button></>}><p>L'agent deixarà de poder enviar informes immediatament. Per tornar-lo a connectar caldrà una clau nova.</p></Dialog>
    </div>
  );
}
const ACTIONS: Record<string, string> = {
  "incidencia.crea": "ha registrat", "incidencia.assigna": "ha assignat", "incidencia.inicia": "ha començat", "incidencia.resol": "ha resolt", "incidencia.tanca": "ha tancat", "incidencia.reobre": "ha reobert", "incidencia.descarta": "ha descartat", "incidencia.fusiona": "ha fusionat", "incidencia.nota": "ha afegit una nota a", "incidencia.edita": "ha corregit",
  "ordre.crea": "ha creat l'ordre", "ordre.actualitza": "ha actualitzat l'ordre", "episodi.crea": "ha obert l'episodi", "episodi.actualitza": "ha actualitzat l'episodi", "avis.envia": "ha enviat un avís", "zona.actualitza": "ha actualitzat la zona",
  "document.puja": "ha pujat un document", "exporta.puertos_del_estado": "ha exportat l'Excel de Puertos del Estado", "exporta.rosmiman": "ha exportat a ROSMIMAN", "safata.accepta": "ha acceptat un informe d'IA", "safata.rebutja": "ha rebutjat un informe d'IA",
  "clau.crea": "ha creat una clau d'agent", "clau.revoca": "ha revocat una clau d'agent", "usuari.crea": "ha donat accés a algú", "usuari.activa": "ha tornat a donar accés", "usuari.desactiva": "ha retirat un accés", "sessio.entra": "ha entrat", "configuracio.canvia": "ha canviat la configuració", "agent.edita": "ha canviat el contacte de", "privacitat.purga": "ha esborrat dades personals antigues", "demostracio.reinicia": "ha reiniciat la demostració",
  "incidencia.no_duplicat": "ha confirmat que no és un repetit", "incidencia.confirma_episodi": "ha confirmat l'episodi de", "pare.accepta": "ha decidit sol un informe d'IA",
  "sensor.crea": "ha donat d'alta el sensor", "sensor.actualitza": "ha canviat el sensor", "alerta.crea": "ha creat l'alerta", "alerta.confirma": "ha confirmat l'alerta", "alerta.descarta": "ha descartat l'alerta", "importa.rosmiman": "ha llegit l'estat de ROSMIMAN",
};
const HIDE_DETAIL = ["episodi.actualitza", "configuracio.canvia"]; // noms interns de camps, no diuen res a qui ho llegeix
const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="grid gap-x-4 border-t border-line pt-3 sm:grid-cols-[14rem_minmax(0,1fr)]"><dt className="text-muted">{k}</dt><dd className="break-all">{children}</dd></div>;

function Privacy({ audit }: { audit: AuditEntry<string>[] }) {
  const { settings, zone, org } = useApp();
  const { busy, run } = useAction();
  const [days, setDays] = useState(String(settings.retentionDays));
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Dades personals">
        <ul className="mb-4 grid list-disc gap-1 pl-5"><li>Es pot avisar sense donar cap dada personal.</li><li>Les fotos perden les metadades (lloc, hora i model de mòbil) abans d'enviar-se.</li><li>Les entitats externes i els equips no veuen el nom ni el contacte de qui avisa.</li><li>El nom i el contacte s'esborren sols un temps després de tancar la incidència. El text original dels informes d'IA, un cop revisats, també.</li></ul>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => api("/api/settings", { method: "PATCH", body: { retentionDays: Number(days) } }), "Desat"); }}><div className="w-72"><Field label="Esborra'ls al cap de (dies)">{(id) => <input id={id} type="number" min={1} className="field tnum" value={days} onChange={(e) => setDays(e.target.value)} />}</Field></div><Button type="submit" busy={busy}>Desa</Button></form>
      </Section>
      <Section title="Registre d'activitat" pad={false}>{audit.length ? <ul className="border-t border-line">{audit.map((a) => <li key={a._id} className="flex flex-wrap gap-x-4 border-b border-line px-4 py-2 last:border-0"><span className="tnum w-36 text-muted">{fmtDateTime(a.at)}</span><span className="min-w-0 flex-1"><b className="font-semibold">{a.by}</b> {ACTIONS[a.action] ?? a.action} <span className="text-muted">{[/^(INC|OT|EP|ALR)-/.test(a.target) ? a.target : a.action.startsWith("zona") ? zone(a.target)?.name : a.action.startsWith("agent") ? org(a.target)?.name : "", HIDE_DETAIL.includes(a.action) ? "" : a.detail].filter(Boolean).join(" · ")}</span></span></li>)}</ul> : <p className="px-4 pb-4 text-muted">Encara no hi ha activitat.</p>}</Section>
    </div>
  );
}

function Sensors() {
  const { settings, publicUrl, zone, now } = useApp();
  const { data } = useApi<Sensor<string>[]>("/api/sensors");
  const { busy, run } = useAction();
  const [add, setAdd] = useState(false);
  return (
    <div className="grid max-w-4xl gap-4">
      <Section title="Quan avisa directament el SAC">
        <p className="mb-3 text-muted">Cada mesura que supera un llindar crea o actualitza una alerta predictiva. A partir d'aquest nivell, el SAC rep a més un avís intern.</p>
        <Choice<LevelId> label="Nivell" cols="grid-cols-3" value={settings.alertDirectLevel} onChange={(alertDirectLevel) => run(() => api("/api/settings", { method: "PATCH", body: { alertDirectLevel } }), "Desat")} options={(Object.keys(LEVELS) as LevelId[]).map((l) => ({ v: l, label: `${LEVELS[l].label} o més`, help: LEVELS[l].help }))} />
        <p className="mt-3 text-[.87rem] text-muted">Els llindars són els mateixos que els de la previsió (apartat Terminis i llindars).</p>
      </Section>
      <Section title="Sensors" pad={false} aside={<Button size="sm" variant="brand" onClick={() => setAdd(true)}>Dona'n d'alta un</Button>}>
        {!data ? <Loading rows={3} /> : data.length ? <ul className="border-t border-line">{data.map((x) => (
          <li key={x._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 last:border-0">
            <span className="min-w-56 flex-1"><b className="font-semibold">{x.name}</b><span className="block text-[.87rem] text-muted"><code>{x._id}</code>{x.devEui && <> · DevEUI <code>{x.devEui}</code></>} · {zone(x.zoneId)?.name} · {x.metrics.map((m) => METRICS[m].label.toLowerCase()).join(", ")}</span><span className="block text-[.87rem] text-muted">{x.lastSeenAt ? `Última lectura ${since(x.lastSeenAt, now)}` : "Encara no ha enviat res"}</span></span>
            {!x.active && <Pill>Desactivat</Pill>}
            <Button size="sm" busy={busy} onClick={() => run(() => api(`/api/sensors/${x._id}`, { method: "PATCH", body: { active: !x.active } }), x.active ? "Sensor desactivat" : "Sensor activat")}>{x.active ? "Desactiva'l" : "Activa'l"}</Button>
          </li>
        ))}</ul> : <p className="px-4 pb-4 text-muted">Encara no n'hi ha cap. Les lectures de sensors que no estiguin donats d'alta es rebutgen, perquè cada mesura ha de ser traçable.</p>}
      </Section>
      <Section title="Per al servidor de xarxa LoRaWAN">
        <dl className="grid gap-3">
          <Row k="Integració HTTP (webhook)"><code>POST {publicUrl}/api/v1/lectures</code></Row>
          <Row k="Capçalera">Authorization: Bearer <i>clau creada a Agents d'IA</i></Row>
          <Row k="Formats">The Things Stack (v3), ChirpStack (v4) o genèric: <code>{`{"sensorId": "...", "at": "ISO", "values": {"gust": 96}}`}</code></Row>
          <Row k="Seguretat">El xifratge AES-128 de LoRaWAN el desfà el servidor de xarxa amb les claus de sessió de cada dispositiu. Fins a Embat, per HTTPS i amb clau d'API.</Row>
        </dl>
      </Section>
      {add && <AddSensor onClose={() => setAdd(false)} />}
    </div>
  );
}
function AddSensor({ onClose }: { onClose: () => void }) {
  const { busy, run } = useAction();
  const [f, set] = useState({ id: "", devEui: "", name: "", zoneId: "", metrics: ["gust", "wind"] as MetricId[] });
  const save = async () => { if (await run(() => api("/api/sensors", { body: { ...f, devEui: f.devEui || null } }), "Sensor donat d'alta")) onClose(); };
  return (
    <Dialog open wide onClose={onClose} title="Dona d'alta un sensor" footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={!f.id || !f.name || !f.zoneId || !f.metrics.length} onClick={save}>Dona'l d'alta</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Identificador" hint="El device_id del servidor de xarxa.">{(id) => <input id={id} className="field font-mono" maxLength={60} value={f.id} onChange={(e) => set({ ...f, id: e.target.value.trim() })} />}</Field>
        <Field label="DevEUI" optional hint="16 caràcters hexadecimals.">{(id) => <input id={id} className="field font-mono" maxLength={16} value={f.devEui} onChange={(e) => set({ ...f, devEui: e.target.value.trim() })} />}</Field>
        <Field label="Nom">{(id) => <input id={id} className="field" maxLength={80} placeholder="Anemòmetre del Moll de Costa" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} />}</Field>
        <Field label="Zona">{(id) => <ZoneSelect id={id} value={f.zoneId} onChange={(zoneId) => set({ ...f, zoneId })} />}</Field>
      </div>
      <div className="grid gap-2"><span className="font-semibold">Què mesura</span><Chips label="Mesures" value={f.metrics} onChange={(metrics) => set({ ...f, metrics: metrics as MetricId[] })} options={METRIC_IDS.map((m) => ({ v: m, label: `${METRICS[m].label} (${METRICS[m].unit})` }))} /></div>
    </Dialog>
  );
}
