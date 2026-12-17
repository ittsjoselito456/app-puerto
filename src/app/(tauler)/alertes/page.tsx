"use client";
import { Link2, RadioTower, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { Figure } from "@/components/charts";
import { ImpactIcon, PhenomenonIcon } from "@/components/icons";
import { ReasonDialog } from "@/components/incident-forms";
import { Button, Dialog, Empty, Field, LevelBadge, Loading, Pill, Section, cx, useAction } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { IMPACTS, PHENOMENA, STATUSES } from "@/lib/domain";
import { fmtDateTime, fmtTime, num, since } from "@/lib/format";
import { METRICS, type MetricId } from "@/lib/lora";
import type { AlertStatus, Incident, PredictiveAlert, Sensor } from "@/lib/types";

interface Data { alerts: PredictiveAlert<string>[]; sensors: Sensor<string>[]; accuracy: { confirmed: number; discarded: number; active: number; pct: number | null } }
const ST: Record<AlertStatus, { label: string; cls: string }> = {
  activa: { label: "Activa", cls: "bg-warn-soft text-warn" }, confirmada: { label: "Confirmada", cls: "bg-ok-soft text-ok" }, descartada: { label: "Descartada", cls: "bg-sunken text-muted" },
};
const value = (m: MetricId, v: number) => `${num(v, m === "wave" || m === "seaLevel" ? 2 : 1)}${METRICS[m].unit === "°" ? "°" : ` ${METRICS[m].unit}`}`;

export default function Alertes() {
  const { data, error } = useApi<Data>("/api/alerts");
  const { can, now } = useApp();
  if (error?.status === 403) return <Empty title="Les alertes dels sensors són per al personal del port" />;
  if (!data) return <Loading rows={6} />;
  const active = data.alerts.filter((a) => a.status === "activa" || +new Date(a.window.to) > now);
  const past = data.alerts.filter((a) => !active.includes(a));
  const a = data.accuracy;
  return (
    <div className="grid gap-4">
      <PageTitle title="Alertes predictives" sub="La xarxa de sensors LoRa compara cada mesura amb els llindars del port, sense IA. Una alerta es confirma quan s'hi vincula un impacte real." />
      <section className="card grid grid-cols-2 gap-5 p-5 sm:grid-cols-4">
        <Figure label="Alertes actives" value={a.active} tone={a.active ? "stop" : "ok"} note="Esperant impactes" />
        <Figure label="Confirmades" value={a.confirmed} note="Amb un impacte vinculat" />
        <Figure label="Descartades" value={a.discarded} note="Sense cap impacte" />
        <Figure label="Encert de la mare" value={a.pct != null ? `${a.pct} %` : "..."} note="Aquest any" />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Section title="Ara mateix" pad={false}>
            {active.length ? <ul className="border-t border-line">{active.map((x) => <AlertRow key={x._id} a={x} manage={can("gestiona")} />)}</ul>
              : <Empty icon={<RadioTower size={30} />} title="Cap sensor supera els llindars">Si una mesura els supera, l'alerta surt aquí i, si el nivell és alt, el SAC rep un avís.</Empty>}
          </Section>
          {past.length > 0 && (
            <Section title="Historial" pad={false}>
              <ul className="border-t border-line">{past.slice(0, 40).map((x) => <AlertRow key={x._id} a={x} manage={false} compact />)}</ul>
            </Section>
          )}
        </div>
        <Sensors sensors={data.sensors} now={now} />
      </div>
    </div>
  );
}

function AlertRow({ a, manage, compact }: { a: PredictiveAlert<string>; manage: boolean; compact?: boolean }) {
  const { zone } = useApp();
  const [dlg, setDlg] = useState<"link" | "discard" | null>(null);
  return (
    <li className="grid gap-2 border-b border-line px-4 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <LevelBadge l={a.level} /><Pill className={ST[a.status].cls}>{ST[a.status].label}</Pill>
        <b className="inline-flex items-center gap-1.5 font-semibold"><PhenomenonIcon id={a.phenomenon} size={17} />{PHENOMENA[a.phenomenon].label} a {zone(a.zoneId)?.name ?? a.zoneId}</b>
        <span className="tnum ml-auto text-[.87rem] text-muted">{a._id}</span>
      </div>
      <p className="text-[.93rem]">
        Pic: <b className="tnum font-semibold">{value(a.peak.metric, a.peak.value)}</b> ({METRICS[a.peak.metric].label.toLowerCase()}, sensor {a.peak.sensorId}, {fmtTime(a.peak.at)}).
        <span className="text-muted"> Finestra: {fmtDateTime(a.window.from)} - {fmtDateTime(a.window.to)}.</span>
      </p>
      {!compact && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[.93rem] text-muted">Pot provocar: {a.predictedImpacts.map((i) => <span key={i} className="inline-flex items-center gap-1"><ImpactIcon id={i} size={15} />{IMPACTS[i].label.toLowerCase()}</span>)}</p>}
      {(a.impactIds.length > 0 || a.reason) && (
        <p className="text-[.93rem]">{a.impactIds.length > 0 ? <>Impactes: {a.impactIds.map((id, k) => <span key={id}>{k > 0 && ", "}<Link href={`/incidencies/${id}`} className="font-semibold text-brand underline underline-offset-3">{id}</Link></span>)}</> : <span className="text-muted">{a.reason}</span>}{a.closedBy && <span className="text-muted"> · {a.closedBy}</span>}</p>
      )}
      {manage && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setDlg("link")}><Link2 size={15} />Vincula a un impacte</Button>
          {a.status === "activa" && <Button size="sm" variant="danger" onClick={() => setDlg("discard")}><X size={15} />Descarta-la</Button>}
        </div>
      )}
      {dlg === "link" && <LinkDialog a={a} onClose={() => setDlg(null)} />}
      {dlg === "discard" && <ReasonDialog danger title={`Descarta ${a._id}`} label="Per què no se n'espera cap impacte?" cta="Descarta-la" onClose={() => setDlg(null)} onSubmit={(reason) => api(`/api/alerts/${a._id}`, { body: { action: "descarta", reason } })} />}
    </li>
  );
}

function LinkDialog({ a, onClose }: { a: PredictiveAlert<string>; onClose: () => void }) {
  const { data } = useApi<Incident<string>[]>(`/api/incidents?zoneId=${a.zoneId}`);
  const { busy, run } = useAction();
  const [id, setId] = useState("");
  const from = +new Date(a.window.from) - 6 * 3600_000;
  const list = (data ?? []).filter((i) => i.status !== "descartada" && +new Date(i.createdAt) >= from && !a.impactIds.includes(i._id));
  return (
    <Dialog open onClose={onClose} title={`Vincula ${a._id} a un impacte`} footer={<><Button onClick={onClose}>Cancel·la</Button><Button variant="primary" busy={busy} disabled={!id} onClick={async () => { if (await run(() => api(`/api/alerts/${a._id}`, { body: { action: "confirma", incidentId: id } }), "Alerta confirmada")) onClose(); }}>Vincula-la</Button></>}>
      <p className="text-muted">El pare ho fa sol quan l'impacte és de la mateixa zona, dins de la finestra i d'un tipus previst. Aquí es pot fer a mà.</p>
      <Field label="Impacte de la zona">{(fid) => (
        <select id={fid} className="field" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">{data ? (list.length ? "Tria'n un" : "No n'hi ha cap de recent en aquesta zona") : "Carregant..."}</option>
          {list.map((i) => <option key={i._id} value={i._id}>{i._id} · {i.title} ({STATUSES[i.status].label.toLowerCase()})</option>)}
        </select>
      )}</Field>
    </Dialog>
  );
}

function Sensors({ sensors, now }: { sensors: Sensor<string>[]; now: number }) {
  const { zone, can } = useApp();
  return (
    <Section title="Sensors LoRa" aside={can("configura") && <Link href="/configuracio?apartat=sensors" className="font-semibold text-brand underline underline-offset-3">Gestiona'ls</Link>}>
      {sensors.length ? (
        <ul className="grid gap-3">
          {sensors.map((x) => {
            const stale = !x.lastSeenAt || now - +new Date(x.lastSeenAt) > 3 * 3600_000;
            return (
              <li key={x._id} className={cx("rounded-xl border border-line p-3", !x.active && "opacity-60")}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3"><b className="font-semibold">{x.name}</b><span className="text-[.87rem] text-muted">{zone(x.zoneId)?.name}</span></div>
                <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                  {(Object.entries(x.lastValues) as [MetricId, number][]).filter(([m]) => METRICS[m]).map(([m, v]) => <div key={m} className="flex gap-1.5"><dt className="text-muted">{METRICS[m].label}</dt><dd className="tnum font-semibold">{value(m, v)}</dd></div>)}
                </dl>
                <p className={cx("mt-1 text-[.87rem]", stale ? "text-warn" : "text-muted")}>{!x.active ? "Desactivat" : x.lastSeenAt ? `Última lectura ${since(x.lastSeenAt, now)}` : "Encara no ha enviat res"}{x.lastSignal?.rssi != null && ` · ${x.lastSignal.rssi} dBm`}<span className="ml-1.5 font-mono text-[.8rem]">{x._id}</span></p>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-muted">Encara no hi ha cap sensor. {can("configura") ? "Dona'ls d'alta a Configuració > Sensors LoRa i apunta el servidor de xarxa a /api/v1/lectures." : "Administració els pot donar d'alta."}</p>}
    </Section>
  );
}
