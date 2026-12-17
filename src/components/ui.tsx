"use client";
import { Check, CircleAlert, LoaderCircle, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { LEVELS, OP_STATUSES, ORDER_STATUSES, PRIORITIES, SEVERITIES, STATUSES, type LevelId, type OpStatusId, type OrderStatusId, type PriorityId, type Severity, type StatusId } from "@/lib/domain";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------------------------------------------------------------- Botons
const VARIANTS = {
  primary: "bg-accent text-accent-ink hover:brightness-110",
  brand: "bg-brand text-surface hover:brightness-110",
  plain: "bg-surface text-ink border border-line hover:bg-sunken",
  ghost: "text-ink hover:bg-sunken",
  danger: "bg-surface text-stop border border-line hover:bg-stop-soft",
};
export function Button({ variant = "plain", size = "md", busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; size?: "sm" | "md" | "lg"; busy?: boolean }) {
  const s = { sm: "min-h-8 px-2.5 text-[.87rem] gap-1.5", md: "min-h-10 px-4 gap-2", lg: "min-h-13 px-6 text-[1.07rem] gap-2.5" }[size];
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={cx("inline-flex shrink-0 items-center justify-center rounded-lg font-semibold transition-[filter,background-color] disabled:opacity-50", VARIANTS[variant], s, className)}>
      {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden />}{children}
    </button>
  );
}

// ---------------------------------------------------------------- Etiquetes
const PRIO: Record<PriorityId, string> = { P1: "bg-[#c62828] text-white", P2: "bg-[#d9540f] text-white", P3: "bg-brand-soft text-brand", P4: "bg-sunken text-muted" };
export const PriorityBadge = ({ p, long }: { p: PriorityId; long?: boolean }) => (
  <span title={`Prioritat ${p}: ${PRIORITIES[p].label}`} className={cx("inline-flex h-6 items-center rounded-md px-2 text-[.8rem] font-bold whitespace-nowrap", PRIO[p])}>{p}{long && <span className="ml-1.5 font-semibold">{PRIORITIES[p].label}</span>}</span>
);
const ST: Record<StatusId, string> = { nova: "bg-accent-soft text-accent", validada: "bg-brand-soft text-brand", en_curs: "bg-warn-soft text-warn", resolta: "bg-ok-soft text-ok", tancada: "bg-sunken text-muted", descartada: "bg-sunken text-muted" };
export const StatusBadge = ({ s }: { s: StatusId }) => <Pill className={ST[s]}>{STATUSES[s].label}</Pill>;
const OST: Record<OrderStatusId, string> = { pendent: ST.validada, en_curs: ST.en_curs, feta: ST.resolta, cancellada: ST.tancada };
export const OrderBadge = ({ s }: { s: OrderStatusId }) => <Pill className={OST[s]}>{ORDER_STATUSES[s].label}</Pill>;
const OPC: Record<OpStatusId, string> = { operatiu: "bg-ok-soft text-ok", limitat: "bg-warn-soft text-warn", aturat: "bg-stop-soft text-stop" };
export const OpBadge = ({ s }: { s: OpStatusId }) => <Pill className={OPC[s]}><i className={cx("size-2", s === "aturat" ? "rounded-[1px]" : "rounded-full")} style={{ background: "currentColor" }} />{OP_STATUSES[s].label}</Pill>;
const LV: Record<LevelId, string> = { groc: "bg-[#ffd84d] text-[#2b2200]", taronja: "bg-[#f08c1f] text-[#271400]", vermell: "bg-[#c62828] text-white" };
export const LevelBadge = ({ l }: { l: LevelId }) => <Pill className={LV[l]}>Nivell {LEVELS[l].label.toLowerCase()}</Pill>;
export const Pill = ({ className, children }: { className?: string; children: ReactNode }) => <span className={cx("inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[.8rem] font-semibold whitespace-nowrap", className ?? "bg-sunken text-muted")}>{children}</span>;

export function SeverityBars({ v }: { v: Severity }) {
  return (
    <span className="inline-flex items-center gap-2" title={`Severitat ${v} de 5`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => <i key={n} className="w-[5px] rounded-[1px]" style={{ height: 5 + n * 2, background: n <= v ? ["#656c85", "#257de0", "#f2a600", "#e0600f", "#c62828"][v - 1] : "var(--line)" }} />)}
      </span>{SEVERITIES[v].label}
    </span>
  );
}

// ---------------------------------------------------------------- Formularis
export function Field({ label, hint, children, optional }: { label: string; hint?: ReactNode; optional?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="font-semibold">{label}{optional && <span className="ml-1.5 font-normal text-muted">(opcional)</span>}</label>
      {children(id)}
      {hint && <p className="text-[.87rem] text-muted">{hint}</p>}
    </div>
  );
}
export function Choice<T extends string | number>({ value, onChange, options, label, cols }: { value: T | null; onChange: (v: T) => void; options: { v: T; label: ReactNode; help?: string }[]; label: string; cols?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid gap-2", cols ?? "grid-cols-2")}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={cx("min-h-11 rounded-lg border px-3 py-2 text-left font-semibold", value === o.v ? "border-brand bg-brand-soft text-brand ring-1 ring-brand" : "border-line bg-surface hover:bg-sunken")}>
          {o.label}{o.help && <span className="block text-[.85rem] font-normal text-muted">{o.help}</span>}
        </button>
      ))}
    </div>
  );
}
export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-left hover:bg-sunken">
      <span><span className="font-semibold">{label}</span>{help && <span className="block text-[.87rem] text-muted">{help}</span>}</span>
      <span className={cx("relative h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-line")}><i className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]", checked ? "left-[22px]" : "left-0.5")} /></span>
    </button>
  );
}
export function Chips({ value, onChange, options, label }: { value: string[]; onChange: (v: string[]) => void; options: { v: string; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.v);
        return <button key={o.v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.v) : [...value, o.v])} className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[.93rem] font-medium", on ? "border-brand bg-brand text-surface" : "border-line hover:bg-sunken")}>{on && <Check size={14} aria-hidden />}{o.label}</button>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Diàleg
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={cx("max-h-[92dvh] w-[min(94vw,var(--w))] flex-col overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl open:flex", wide ? "[--w:760px]" : "[--w:560px]")}>
      {open && <>
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <h2 id={id} className="text-[1.2rem]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tanca" className="grid size-9 place-items-center rounded-lg hover:bg-sunken"><X size={19} /></button>
        </header>
        <div className="grid gap-5 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface px-5 py-3.5">{footer}</footer>}
      </>}
    </dialog>
  );
}

// ---------------------------------------------------------------- Avisos flotants
type Toast = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, set] = useState<Toast[]>([]);
  const n = useRef(0);
  const add = useCallback((text: string, bad?: boolean) => {
    const id = ++n.current;
    set((l) => [...l.slice(-2), { id, text, bad }]);
    setTimeout(() => set((l) => l.filter((t) => t.id !== id)), bad ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={add}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-[2000] grid justify-items-center gap-2 px-4 lg:bottom-6">
        {list.map((t) => <div key={t.id} className={cx("pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-xl px-4 py-3 font-medium shadow-xl", t.bad ? "bg-[#a51d1d] text-white" : "bg-ink text-bg")}>{t.bad ? <CircleAlert size={18} className="shrink-0" /> : <Check size={18} className="shrink-0" />}{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
/** Executa una acció i explica què ha passat: un sol lloc per a l'estat ocupat i els errors. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast(ok); return true; }
    catch (e) { toast(e instanceof Error ? e.message : "Alguna cosa no ha anat bé", true); return false; }
    finally { setBusy(false); }
  }, [toast]);
  return { busy, run };
}

// ---------------------------------------------------------------- Estructura
export const Empty = ({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) => (
  <div className="grid justify-items-center gap-2 px-6 py-12 text-center"><span className="text-muted">{icon}</span><p className="text-[1.1rem] font-semibold">{title}</p>{children && <div className="max-w-md text-muted">{children}</div>}</div>
);
export const Loading = ({ rows = 4 }: { rows?: number }) => <div className="grid gap-3 p-4" aria-label="Carregant">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-sunken" />)}</div>;
export const Section = ({ title, aside, children, className, pad = true }: { title: string; aside?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={cx("card flex min-w-0 flex-col", className)}>
    <header className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3 pb-2"><h2 className="text-[1.1rem]">{title}</h2>{aside}</header>
    <div className={cx("min-h-0 flex-1", pad && "px-4 pb-4")}>{children}</div>
  </section>
);