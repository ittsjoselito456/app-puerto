"use client";
import { Check, Phone, PhoneOff, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { ImpactIcon } from "@/components/icons";
import { ZoneSelect } from "@/components/incident-forms";
import { Button, Empty, Field, Loading, Pill, Section, Toggle, cx, useAction } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { IMPACTS, IMPACT_IDS, PHENOMENA, type ImpactId } from "@/lib/domain";
import { duration, fmtDateTime, fmtTime } from "@/lib/format";
import type { Call } from "@/lib/types";

interface Data {
  calls: Call<string>[];
  config: { configured: boolean; ai: boolean; lang: string; model: string; forward: boolean; voiceUrl: string; statusUrl: string };
}
const said = (c: Call<string>) => [...c.segments].sort((a, b) => a.seq - b.seq).map((x) => x.text).join(" ");

export default function Trucades() {
  const { now } = useApp();
  const [fast, setFast] = useState(false);
  // Mentre hi ha una trucada en curs, el text es consulta cada segon i mig
  const { data, error } = useApi<Data>("/api/calls", fast ? 1500 : 8000);
  const live = data?.calls.filter((c) => c.status === "en_curs") ?? [];
  useEffect(() => setFast(live.length > 0), [live.length]);
  if (error?.status === 403) return <Empty title="Aquesta pantalla és per al SAC" />;
  if (!data) return <Loading rows={5} />;
  const done = data.calls.filter((c) => c.status !== "en_curs");
  const cfg = data.config;
  return (
    <div className="grid gap-4">
      <PageTitle title="Trucades en directe" sub="El que diu qui truca, transcrit mentre parla, i el formulari que s'omple sol. Només es transcriu la seva veu, i se li avisa en començar." />
      {!cfg.configured && <Setup cfg={cfg} />}
      {cfg.configured && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-[.93rem] text-muted">
          <span>Transcripció: {cfg.lang} · model {cfg.model}</span>
          <span>{cfg.forward ? "Es passa al telèfon del SAC" : "Recollida automàtica (sense telèfon del SAC configurat)"}</span>
          <span>{cfg.ai ? "En penjar, l'informe el fa la IA" : "En penjar, l'informe es fa per regles i el revisa el SAC"}</span>
        </p>
      )}
      {live.length ? live.map((c) => <LiveCall key={c._id} c={c} now={now} />) : (
        <div className="card"><Empty icon={<Phone size={30} />} title="Ara no hi ha cap trucada en curs">Quan algú truqui al número del port, el que digui sortirà aquí mentre parla.</Empty></div>
      )}
      {done.length > 0 && (
        <Section title="Últimes trucades" pad={false}>
          <ul className="border-t border-line">
            {done.map((c) => {
              const t = said(c);
              return (
                <li key={c._id} className="grid gap-1 border-b border-line px-4 py-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <b className="tnum font-semibold">{fmtDateTime(c.startedAt)}</b>
                    <span className="text-muted">{c.caller || "Número esborrat"}{c.endedAt && ` · ${duration((+new Date(c.endedAt) - +new Date(c.startedAt)) / 60_000)}`}</span>
                    {c.extractedBy && <Pill className={c.extractedBy === "ia" ? "bg-brand-soft text-brand" : undefined}>{c.extractedBy === "ia" ? "Informe fet per la IA" : "Informe per regles"}</Pill>}
                    <span className="ml-auto">{c.incidentId ? <Link href={`/incidencies/${c.incidentId}`} className="font-semibold text-brand underline underline-offset-3">{c.incidentId}</Link> : c.inboxId ? <Link href="/safata" className="font-semibold text-brand underline underline-offset-3">A la safata</Link> : <span className="text-muted">{c.purgedAt ? "Esborrada per privacitat" : t ? "Sense informe" : "No ha dit res"}</span>}</span>
                  </div>
                  {t && <p className="line-clamp-2 text-[.93rem] text-muted">{t}</p>}
                  {c.error && <p className="text-[.87rem] text-stop">{c.error}</p>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}

function LiveCall({ c, now }: { c: Call<string>; now: number }) {
  const { zone } = useApp();
  const { busy, run } = useAction();
  const box = useRef<HTMLDivElement>(null);
  const s = c.suggestion;
  const text = said(c);
  // Els camps que el SAC toca ja no els torna a omplir la transcripció
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [f, setF] = useState({ impact: "" as ImpactId | "", zoneId: "", description: "", place: "", danger: false, blocks: false });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setTouched((t) => ({ ...t, [k]: true })); setF((x) => ({ ...x, [k]: v })); };
  useEffect(() => {
    if (!s) return;
    setF((x) => ({
      impact: touched.impact ? x.impact : s.impact ?? x.impact, zoneId: touched.zoneId ? x.zoneId : s.zoneId ?? x.zoneId,
      description: touched.description ? x.description : s.description, place: x.place,
      danger: touched.danger ? x.danger : s.danger, blocks: touched.blocks ? x.blocks : s.blocks,
    }));
  }, [s, touched]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [text, c.partial]);
  const create = () => run(() => api(`/api/calls/${c._id}`, { body: { action: "crea", ...f, phenomenon: s?.phenomenon ?? null } }), "Incidència creada");
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <span className="relative mr-1 flex size-3"><span className="absolute inline-flex size-full animate-ping rounded-full bg-stop opacity-60" /><span className="relative inline-flex size-3 rounded-full bg-stop" /></span>
        <b className="font-semibold">En directe</b><span className="text-muted">{c.caller} · des de les {fmtTime(c.startedAt)} ({duration(Math.max(1, (now - +new Date(c.startedAt)) / 60_000))})</span>
        <Button size="sm" variant="ghost" className="ml-auto" busy={busy} onClick={() => run(() => api(`/api/calls/${c._id}`, { body: { action: "tanca" } }), "Trucada tancada")}><PhoneOff size={15} />Dona-la per acabada</Button>
      </header>
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,1fr)]">
        <div className="min-w-0">
          <h2 className="mb-1.5 font-semibold">Què diu</h2>
          <div ref={box} aria-live="polite" className="max-h-72 min-h-40 overflow-y-auto rounded-xl bg-sunken p-4 text-[1.07rem] leading-relaxed">
            {text || c.partial ? <>{text} <span className="text-muted italic">{c.partial}</span></> : <span className="text-muted">Esperant que parli...</span>}
          </div>
          {c.error && <p className="mt-2 rounded-lg bg-stop-soft px-3 py-2 text-stop">La transcripció ha fallat: {c.error}. Comproveu l'idioma i el model (TWILIO_STT_LANG, TWILIO_STT_MODEL).</p>}
          {s && (s.matched.length > 0 || s.zoneCandidates.length > 0) && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-[.93rem]"><Sparkles size={15} className="text-brand" aria-hidden />Detectat:
              {s.impact && <Pill className="bg-brand-soft text-brand"><ImpactIcon id={s.impact} size={14} />{IMPACTS[s.impact].label}</Pill>}
              {s.zoneCandidates.map((z) => <Pill key={z} className={s.zoneId === z ? "bg-brand-soft text-brand" : "bg-warn-soft text-warn"}>{zone(z)?.name ?? z}</Pill>)}
              {s.phenomenon && <Pill>{PHENOMENA[s.phenomenon].label}</Pill>}{s.danger && <Pill className="bg-stop-soft text-stop">Perill</Pill>}{s.blocks && <Pill className="bg-warn-soft text-warn">Talla el pas</Pill>}
              {s.zoneCandidates.length > 1 && <span className="text-warn">Diu més d'una zona: pregunta-li on és exactament.</span>}
            </p>
          )}
        </div>
        <div className="grid content-start gap-3">
          {c.incidentId ? (
            <div className="rounded-xl bg-ok-soft p-4 text-ok"><p className="flex items-center gap-2 font-semibold"><Check size={18} />Incidència creada: <Link href={`/incidencies/${c.incidentId}`} className="underline underline-offset-3">{c.incidentId}</Link></p><p className="mt-1 text-[.93rem]">En penjar, la transcripció hi quedarà enllaçada.</p></div>
          ) : <>
            <h2 className="font-semibold">Incidència</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipus">{(id) => <select id={id} className="field" value={f.impact} onChange={(e) => set("impact", e.target.value as ImpactId)}><option value="">Tria'l</option>{IMPACT_IDS.map((x) => <option key={x} value={x}>{IMPACTS[x].label}</option>)}</select>}</Field>
              <Field label="Zona">{(id) => <ZoneSelect id={id} value={f.zoneId} onChange={(v) => set("zoneId", v)} />}</Field>
            </div>
            <Field label="Què passa">{(id) => <textarea id={id} className="field min-h-20" maxLength={2000} value={f.description} onChange={(e) => set("description", e.target.value)} />}</Field>
            <Field label="Lloc concret" optional>{(id) => <input id={id} className="field" maxLength={160} value={f.place} onChange={(e) => set("place", e.target.value)} />}</Field>
            <div className="grid gap-2 sm:grid-cols-2"><Toggle checked={f.danger} onChange={(v) => set("danger", v)} label="Perill per a les persones" /><Toggle checked={f.blocks} onChange={(v) => set("blocks", v)} label="Talla el pas" /></div>
            <Button variant="primary" busy={busy} disabled={!f.impact || !f.zoneId || f.description.trim().length < 3} onClick={create}><Check size={17} />Crea la incidència</Button>
            <p className="text-[.87rem] text-muted">Si no la crees, en penjar el fill de trucades farà l'informe i el pare decidirà si cal que el revisi el SAC.</p>
          </>}
        </div>
      </div>
    </article>
  );
}

function Setup({ cfg }: { cfg: Data["config"] }) {
  const { publicUrl } = useApp();
  return (
    <Section title="Connecta el número de telèfon">
      <ol className={cx("grid list-decimal gap-2 pl-5")}>
        <li>Compra o fes servir un número de <b className="font-semibold">Twilio</b> amb veu.</li>
        <li>Al número, a «A call comes in», posa el webhook <code className="break-all">{cfg.voiceUrl}</code> (HTTP POST). A «Call status changes», <code className="break-all">{cfg.statusUrl}</code>.</li>
        <li>A les variables d'entorn (Vercel o <code>.env</code>): <code>TWILIO_AUTH_TOKEN</code> (obligatori: comprova que els avisos venen de Twilio), <code>TWILIO_FORWARD_TO</code> (telèfon del SAC, opcional) i, per transcriure en català, <code>TWILIO_STT_LANG=ca-ES</code> i <code>TWILIO_STT_MODEL=chirp_3</code>.</li>
        <li>Opcional: <code>ANTHROPIC_API_KEY</code> perquè l'informe en penjar el faci la IA. Sense, es fa per regles i el revisa el SAC.</li>
        <li>Per provar-ho sense telèfon: <code className="break-all">node scripts/simula-trucada.mjs {publicUrl} EL_TEU_TWILIO_AUTH_TOKEN</code></li>
      </ol>
    </Section>
  );
}
