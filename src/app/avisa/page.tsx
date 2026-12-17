"use client";
import { ArrowLeft, Camera, Check, ChevronRight, CloudOff, LocateFixed, TriangleAlert, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImpactIcon } from "@/components/icons";
import { PublicShell, enqueue, myReports, remember, sendReport, toDataUrl, useLang, useQueue, type MyReport, type Queued } from "@/components/public";
import { Button, Choice, cx, useAction, useToast } from "@/components/ui";
import { ApiError, api, shrink } from "@/lib/client";
import { IMPACT_IDS, type AreaId, type ImpactId, type LevelId, type OpStatusId, type PhaseId, type PhenomenonId, type StatusId } from "@/lib/domain";
import { fmtTime } from "@/lib/format";

const PortMap = dynamic(() => import("@/components/map"), { ssr: false, loading: () => <div className="h-72 animate-pulse rounded-xl bg-sunken" /> });

interface PZone { _id: string; name: string; area: AreaId; lat: number; lon: number; status: OpStatusId }
interface Context { zones: PZone[]; event: { phenomenon: PhenomenonId; level: LevelId; phase: PhaseId } | null }
interface Near { _id: string; impact: ImpactId; zoneId: string; createdAt: string; status: StatusId; confirmations: number }
type Who = "ciutadania" | "treballador" | "apt";
type Done = { kind: "nou" | "sumat"; token: string } | { kind: "cua"; id: string };

const inPort = (lat: number, lon: number) => lat > 41.06 && lat < 41.14 && lon > 1.17 && lon < 1.3;

export default function Avisa() {
  const { lang, t, setLang } = useLang();
  const toast = useToast();
  const { busy, run } = useAction();
  const [ctx, setCtx] = useState<Context>({ zones: [], event: null });
  const [step, setStep] = useState(1);
  const [impact, setImpact] = useState<ImpactId | null>(null);
  const [zoneId, setZone] = useState(""), [pick, setPick] = useState<{ lat: number; lon: number } | null>(null), [place, setPlace] = useState("");
  const [gps, setGps] = useState<"" | "busy" | "ok" | "out" | "no">("");
  const [near, setNear] = useState<Near | null>(null);
  const [danger, setDanger] = useState<boolean | null>(null), [blocks, setBlocks] = useState<boolean | null>(null);
  const [description, setDesc] = useState(""), [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [who, setWho] = useState<Who>("ciutadania"), [name, setName] = useState(""), [contact, setContact] = useState("");
  const [via, setVia] = useState("web"), [done, setDone] = useState<Done | null>(null), [mine, setMine] = useState<MyReport[]>([]);
  const input = useRef<HTMLInputElement>(null), trap = useRef<HTMLInputElement>(null), head = useRef<HTMLHeadingElement>(null);

  const onSent = useCallback((id: string, token: string) => { setDone((d) => (d?.kind === "cua" && d.id === id ? { kind: "nou", token } : d)); setMine(myReports()); }, []);
  const { pending, flush, refresh } = useQueue(onSent);

  useEffect(() => {
    setMine(myReports());
    const q = new URLSearchParams(location.search), z = q.get("zona");
    if (q.get("via") === "qr") setVia("qr");
    api<Context>("/api/public/context").then((c) => {
      setCtx(c); localStorage.setItem("embat-zones", JSON.stringify(c.zones));
      const found = c.zones.find((x) => x._id === z); if (found) { setZone(found._id); setPick({ lat: found.lat, lon: found.lon }); }
    }).catch(() => { try { setCtx({ zones: JSON.parse(localStorage.getItem("embat-zones") ?? "[]"), event: null }); } catch { /* sense dades desades */ } });
    const pop = (e: PopStateEvent) => setStep(e.state?.pas ?? 1);
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const go = (n: number) => { history.pushState({ pas: n }, ""); setStep(n); };
  // En canviar de pas, el focus i la vista tornen a dalt
  const shown = useRef(false);
  useEffect(() => { if (!shown.current) { shown.current = true; return; } window.scrollTo({ top: 0 }); head.current?.focus({ preventScroll: true }); }, [step, done]);

  const nearest = (lat: number, lon: number) => [...ctx.zones].sort((a, b) => Math.hypot(a.lat - lat, (a.lon - lon) * 0.753) - Math.hypot(b.lat - lat, (b.lon - lon) * 0.753))[0]?._id ?? "";
  const mark = (lat: number, lon: number) => { setPick({ lat, lon }); setZone(nearest(lat, lon)); };
  const locate = () => {
    if (!navigator.geolocation) return setGps("no");
    setGps("busy");
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { if (inPort(c.latitude, c.longitude)) { mark(c.latitude, c.longitude); setGps("ok"); } else setGps("out"); }, () => setGps("no"), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 });
  };
  const toDetails = async () => {
    if (!impact || !pick) return;
    let found: Near | undefined;
    try { [found] = await api<Near[]>("/api/public/nearby", { body: { impact, ...pick } }); } catch { /* si falla, seguim: l'avís és el que importa */ }
    if (found) setNear(found); else go(3);
  };
  const confirmSame = () => run(async () => {
    const { token } = await api<{ token: string }>(`/api/public/confirm/${near!._id}`, { method: "POST" });
    remember({ token, impact: near!.impact, at: new Date().toISOString() }); setMine(myReports()); setNear(null); setDone({ kind: "sumat", token });
  });
  const send = () => run(async () => {
    if (trap.current?.value) return setDone({ kind: "nou", token: "REBUT" });
    const imgs: string[] = [];
    for (const p of photos) imgs.push(await toDataUrl(await shrink(p.file, 1400)));
    const q: Queued = { id: crypto.randomUUID?.() ?? String(Date.now()), at: new Date().toISOString(), via, photos: imgs, data: { impact: impact!, ...pick, zoneId, place, description, danger: !!danger, blocks: !!blocks, reporter: { kind: who, name, contact, lang } } };
    try { setDone({ kind: "nou", token: await sendReport(q) }); }
    catch (e) {
      if (!(e instanceof ApiError) || (e.status !== 0 && e.status < 500)) throw e;
      if (!enqueue(q)) throw e;
      refresh(); setDone({ kind: "cua", id: q.id });
    }
    setMine(myReports());
  });
  const restart = () => { setDone(null); setImpact(null); setNear(null); setDanger(null); setBlocks(null); setDesc(""); setPhotos([]); setPlace(""); setGps(""); history.pushState({ pas: 1 }, ""); setStep(1); };

  const shell = { lang, setLang, t };
  const yesNo = [{ v: 1, label: t.yes }, { v: 0, label: t.no }];
  const off = ctx.zones.filter((z) => z.area === "ciutat" && z.status !== "operatiu");

  if (done) return (
    <PublicShell {...shell}>
      {done.kind === "cua" ? (
        <section className="card grid justify-items-center gap-3 p-6 text-center"><span className="grid size-16 place-items-center rounded-full bg-warn-soft text-warn"><CloudOff size={30} /></span><h1 ref={head} tabIndex={-1} className="text-[1.7rem] outline-none">{t.queued}</h1><p className="text-muted">{t.queuedText}</p><Button size="lg" className="w-full" onClick={flush}>{t.retry}</Button></section>
      ) : (
        <section className="card grid justify-items-center gap-3 p-6 text-center"><span className="grid size-16 place-items-center rounded-full bg-ok-soft text-ok"><Check size={34} /></span><h1 ref={head} tabIndex={-1} className="text-[1.7rem] outline-none">{done.kind === "nou" ? t.thanks : t.thanksSame}</h1><p className="text-muted">{t.thanksText}</p><p className="mt-1 text-muted">{t.code}</p><p className="tnum text-[2rem] leading-none font-bold tracking-[.08em]">{done.token}</p><Link href={`/avisa/${done.token}`} className="mt-2 inline-flex min-h-13 w-full items-center justify-center rounded-lg bg-brand px-6 text-[1.07rem] font-semibold text-surface">{t.follow}</Link></section>
      )}
      <Button size="lg" onClick={restart}>{t.again}</Button>
    </PublicShell>
  );

  return (
    <PublicShell {...shell} hero={step === 1 && <div className="pt-6 pb-2"><h1 ref={head} tabIndex={-1} className="text-[2.1rem] leading-[1.05] outline-none">{t.title}</h1><p className="mt-2 text-[1.05rem] text-[#d5dcfa]">{t.sub}</p></div>}>
      <input ref={trap} name="web" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[999rem]" />
      {pending > 0 && <button type="button" onClick={flush} className="flex items-center gap-3 rounded-xl bg-warn-soft p-3.5 text-left font-semibold text-warn"><CloudOff className="shrink-0" /><span className="flex-1">{t.pending(pending)}</span><span className="underline underline-offset-3">{t.retry}</span></button>}

      {step === 1 && <>
        {ctx.event && ctx.event.phase !== "recuperacio" && <p className="flex items-center gap-3 rounded-xl bg-warn-soft p-3.5 font-semibold text-warn"><TriangleAlert className="shrink-0" aria-hidden />{t.event(t.level[ctx.event.level], t.phenomenon[ctx.event.phenomenon])}</p>}
        <div className="grid auto-rows-fr grid-cols-2 gap-2.5 sm:grid-cols-3">
          {IMPACT_IDS.map((i) => <button key={i} type="button" onClick={() => { setImpact(i); setNear(null); go(2); }} className={cx("flex min-h-24 flex-col items-start justify-between gap-2 rounded-xl border bg-surface p-3.5 text-left text-[1.05rem] leading-tight font-semibold hover:border-brand active:bg-brand-soft", impact === i ? "border-brand ring-1 ring-brand" : "border-line")}><ImpactIcon id={i} size={27} className="text-brand" />{t.impact[i]}</button>)}
        </div>
        {off.length > 0 && <ul className="card divide-y divide-line">{off.map((z) => <li key={z._id} className="flex items-center justify-between gap-3 px-4 py-2.5"><span className="font-semibold">{z.name}</span><span className={cx("font-semibold", z.status === "aturat" ? "text-stop" : "text-warn")}>{z.status === "aturat" ? t.closed : t.limited}</span></li>)}</ul>}
        {mine.length > 0 && <section><h2 className="mb-2 text-[1.1rem]">{t.mine}</h2><ul className="card divide-y divide-line">{mine.slice(0, 4).map((m) => <li key={m.token}><Link href={`/avisa/${m.token}`} className="flex min-h-12 items-center gap-3 px-4 py-2"><ImpactIcon id={m.impact} size={19} className="text-muted" /><span className="flex-1 font-medium">{t.impact[m.impact]}</span><span className="tnum text-muted">{m.token}</span><ChevronRight size={17} className="text-muted" /></Link></li>)}</ul></section>}
        <Link href="/entra" className="justify-self-center py-2 text-muted underline underline-offset-3">{t.team}</Link>
      </>}

      {step > 1 && impact && (
        <div className="flex items-center justify-between gap-3"><button type="button" onClick={() => history.back()} className="inline-flex min-h-11 items-center gap-1.5 font-semibold"><ArrowLeft size={18} />{t.back}</button><span className="inline-flex min-w-0 items-center gap-2 text-muted"><ImpactIcon id={impact} size={18} className="shrink-0" /><span className="truncate">{t.impact[impact]}</span><span aria-hidden>·</span><span className="shrink-0">{t.step(step)}</span></span></div>
      )}

      {step === 2 && <>
        <h1 ref={head} tabIndex={-1} className="text-[1.8rem] outline-none">{t.where}</h1>
        <div className="grid gap-2"><Button variant={pick ? "plain" : "brand"} size="lg" busy={gps === "busy"} onClick={locate}>{gps !== "busy" && (gps === "ok" ? <Check size={20} /> : <LocateFixed size={20} />)}{gps === "busy" ? t.gpsBusy : t.gps}</Button>{(gps === "out" || gps === "no") && <p role="status" className="font-medium text-warn">{gps === "out" ? t.gpsOut : t.gpsNo}</p>}</div>
        <div className="grid gap-1.5"><p className="font-semibold">{t.map}</p><PortMap label={t.map} className="h-72 overflow-hidden rounded-xl border border-line" pick={pick} onPick={(a, b) => { mark(a, b); setNear(null); }} zoom={14} /></div>
        <div className="grid gap-1.5"><label htmlFor="zona" className="font-semibold">{t.zone}</label><select id="zona" className="field !min-h-12" value={zoneId} onChange={(e) => { const z = ctx.zones.find((x) => x._id === e.target.value); setZone(e.target.value); setNear(null); setPick(z ? { lat: z.lat, lon: z.lon } : null); }}><option value="">{t.zonePick}</option>{(["ciutat", "port"] as const).map((a) => <optgroup key={a} label={a === "port" ? t.port : t.city}>{ctx.zones.filter((z) => z.area === a).map((z) => <option key={z._id} value={z._id}>{z.name}</option>)}</optgroup>)}</select></div>
        <div className="grid gap-1.5"><label htmlFor="lloc" className="font-semibold">{t.place} <span className="font-normal text-muted">({t.optional})</span></label><input id="lloc" className="field !min-h-12" maxLength={160} placeholder={t.placeHint} value={place} onChange={(e) => setPlace(e.target.value)} /></div>
        {near ? (
          <BottomBar tall><section role="alert" className="grid gap-3 pb-1"><div><h2 className="flex items-center gap-2 text-[1.25rem]"><ImpactIcon id={near.impact} className="text-brand" />{t.known}</h2><p className="mt-1">{t.knownText(fmtTime(near.createdAt))}</p></div><Button variant="primary" size="lg" busy={busy} onClick={confirmSame}>{t.same}</Button><Button size="lg" onClick={() => { setNear(null); go(3); }}>{t.other}</Button></section></BottomBar>
        ) : <BottomBar><Button variant="primary" size="lg" className="w-full" disabled={!pick} onClick={toDetails}>{t.next}</Button></BottomBar>}
      </>}

      {step === 3 && <>
        <h1 ref={head} tabIndex={-1} className="text-[1.8rem] outline-none">{t.details}</h1>
        <div className="grid gap-2"><p className="font-semibold">{t.danger}</p><Choice label={t.danger} value={danger == null ? null : Number(danger)} onChange={(v) => setDanger(!!v)} options={yesNo} /></div>
        <div className="grid gap-2"><p className="font-semibold">{t.blocks}</p><Choice label={t.blocks} value={blocks == null ? null : Number(blocks)} onChange={(v) => setBlocks(!!v)} options={yesNo} /></div>
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2.5">
            {photos.map((p, i) => <span key={p.url} className="relative">{/* Vista prèvia local */}<img src={p.url} alt={`${i + 1}`} className="size-24 rounded-xl object-cover" /><button type="button" aria-label={t.remove} onClick={() => setPhotos(photos.filter((x) => x !== p))} className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-ink text-bg"><X size={16} /></button></span>)}
            {photos.length < 3 && <button type="button" onClick={() => input.current?.click()} className={cx("grid place-content-center justify-items-center gap-1 rounded-xl border-2 border-dashed border-line bg-surface font-semibold hover:border-brand", photos.length ? "size-24" : "h-24 w-full")}><Camera className="text-brand" />{photos.length ? t.photoMore : t.photo}</button>}
          </div>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)); setPhotos([...photos, ...l.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 3)); e.target.value = ""; }} />
          <p className="text-[.93rem] text-muted">{t.photoHint}</p>
        </div>
        <div className="grid gap-1.5"><label htmlFor="text" className="font-semibold">{t.text} <span className="font-normal text-muted">({t.optional})</span></label><textarea id="text" className="field min-h-24" maxLength={2000} value={description} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="grid gap-2"><p className="font-semibold">{t.who}</p><Choice<Who> label={t.who} cols="grid-cols-3" value={who} onChange={setWho} options={[{ v: "ciutadania", label: t.citizen }, { v: "treballador", label: t.worker }, { v: "apt", label: t.staff }]} /></div>
        <details className="card group"><summary className="flex min-h-13 items-center justify-between gap-3 px-4 py-2.5 font-semibold">{t.contact}<ChevronRight size={18} className="shrink-0 text-muted transition-transform group-open:rotate-90" /></summary><div className="grid gap-3 border-t border-line p-4"><div className="grid gap-1.5"><label htmlFor="nom" className="font-semibold">{t.name}</label><input id="nom" autoComplete="name" className="field !min-h-12" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div><div className="grid gap-1.5"><label htmlFor="contacte" className="font-semibold">{t.reach}</label><input id="contacte" className="field !min-h-12" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} /></div></div></details>
        <p className="text-[.93rem] text-muted">{t.privacy}</p>
        <BottomBar><Button variant="primary" size="lg" className="w-full" busy={busy} onClick={() => { if (!impact || !pick) return toast(t.map, true); send(); }}>{t.send}</Button></BottomBar>
      </>}
    </PublicShell>
  );
}

const BottomBar = ({ children, tall }: { children: React.ReactNode; tall?: boolean }) => <div className={cx("fixed inset-x-0 bottom-0 z-[900] border-t border-line bg-surface px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]", tall && "rounded-t-2xl pt-5 shadow-[0_-12px_40px_rgb(0_0_0/.22)]")}><div className="mx-auto max-w-xl">{children}</div></div>;
