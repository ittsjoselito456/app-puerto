"use client";
import { Check, Link2, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ImpactIcon } from "@/components/icons";
import { PublicShell, useLang } from "@/components/public";
import { Button, Loading, cx, useToast } from "@/components/ui";
import { useApi } from "@/lib/client";
import type { ImpactId, StatusId } from "@/lib/domain";
import { LOCALE } from "@/lib/i18n";

interface Track { impact: ImpactId; zone: string; status: StatusId; createdAt: string; confirmations: number; steps: { at: string; text: string }[] }
const PATH: StatusId[] = ["nova", "validada", "en_curs", "resolta"];

/** Seguiment públic: qui avisa veu què se n'ha fet. Això fa que torni a avisar. */
export default function Seguiment() {
  const { token } = useParams<{ token: string }>();
  const { lang, t, setLang } = useLang();
  const toast = useToast();
  const { data: d, error } = useApi<Track>(`/api/public/track/${encodeURIComponent(token)}`);
  const at = (x: string) => new Date(x).toLocaleString(LOCALE[lang], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
  const pos = d ? (d.status === "tancada" ? 3 : PATH.indexOf(d.status)) : -1;
  return (
    <PublicShell lang={lang} setLang={setLang} t={t}>
      {error?.status === 404 ? (
        <section className="card grid gap-2 p-6 text-center"><h1 className="text-[1.5rem]">{t.missing}</h1><p className="text-muted">{t.missingText}</p></section>
      ) : !d ? <Loading /> : <>
        <div><p className="text-muted">{t.tracking} <span className="tnum font-semibold">{token.toUpperCase()}</span></p><h1 className="mt-1 flex items-center gap-3 text-[1.8rem]"><ImpactIcon id={d.impact} size={28} className="shrink-0 text-brand" />{t.impact[d.impact]}</h1><p className="text-[1.05rem]">{d.zone}</p></div>
        <section className="card p-5" aria-live="polite">
          <p className={cx("text-[1.5rem] font-bold", pos === 3 ? "text-ok" : d.status === "descartada" ? "" : "text-brand")}>{t.status[d.status]}</p><p className="mt-1">{t.statusText[d.status]}</p>
          {d.status !== "descartada" && <ol className="mt-5 grid grid-cols-4 gap-1.5">{PATH.map((s, i) => <li key={s} aria-current={i === pos ? "step" : undefined} className="grid content-start gap-1.5"><i className={cx("h-2 rounded-full", i <= pos ? (pos === 3 ? "bg-ok" : "bg-brand") : "bg-line")} /><span className={cx("text-[.87rem] leading-tight", i <= pos ? "font-semibold" : "text-muted")}>{t.status[s]}</span></li>)}</ol>}
        </section>
        {d.confirmations > 0 && <p className="flex items-center gap-2.5 font-semibold"><Users size={19} className="text-brand" />{t.confirmed(d.confirmations)}</p>}
        <ol className="grid">{[...d.steps].reverse().map((s, i) => <li key={i} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3"><span className="flex flex-col items-center"><i className={cx("mt-1 grid size-5 shrink-0 place-items-center rounded-full", i ? "bg-line" : "bg-brand text-surface")}>{!i && <Check size={13} />}</i>{i < d.steps.length - 1 && <i className="w-0.5 flex-1 bg-line" />}</span><span className="pb-5"><span className="block font-semibold">{t.steps[s.text] ?? s.text}</span><time dateTime={s.at} className="text-muted">{at(s.at)}</time></span></li>)}</ol>
        <Button size="lg" onClick={async () => { try { await navigator.clipboard.writeText(location.href); toast(t.copied); } catch { toast(location.href); } }}><Link2 size={19} />{t.copy}</Button>
      </>}
      <Link href="/avisa" className="inline-flex min-h-13 items-center justify-center rounded-lg border border-line bg-surface px-6 text-[1.07rem] font-semibold hover:bg-sunken">{t.again}</Link>
    </PublicShell>
  );
}
