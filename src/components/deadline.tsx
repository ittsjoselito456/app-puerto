"use client";
import { Clock, TimerReset } from "lucide-react";
import { duration } from "@/lib/format";
import { can } from "@/lib/domain";
import type { Incident, SessionUser } from "@/lib/types";
import { useApp } from "./app";
import { cx } from "./ui";

type I = Pick<Incident<string>, "status" | "dueAck" | "dueResolve" | "resolvedAt">;
export const isLate = (i: I, now: number) => (i.status === "nova" ? +new Date(i.dueAck) < now : ["validada", "en_curs"].includes(i.status) && +new Date(i.dueResolve) < now);
/** Temps que queda per fer el pas següent. */
export function Deadline({ i, className }: { i: I; className?: string }) {
  const { now } = useApp();
  if (!["nova", "validada", "en_curs"].includes(i.status)) return null;
  const left = (+new Date(i.status === "nova" ? i.dueAck : i.dueResolve) - now) / 60_000;
  const late = left < 0;
  return <span className={cx("tnum inline-flex items-center gap-1.5 whitespace-nowrap", late ? "font-semibold text-stop" : "text-muted", className)}>{late ? <TimerReset size={15} aria-hidden /> : <Clock size={15} aria-hidden />}{late ? `${duration(-left)} de retard` : `Queden ${duration(left)}`}</span>;
}
const NEXT: Record<string, string> = { nova: "Comprova i assigna", validada: "Comença", en_curs: "Resol", resolta: "Comprova i tanca" };
/** Una entitat externa que només col·labora pot aportar notes i fotos, però l'actuació és de qui la té assignada. */
export const mayAct = (i: Pick<Incident<string>, "orgId">, user: SessionUser) => can(user.role, "actualitza") && (user.role !== "extern" || i.orgId === user.orgId);
/** Què hi pot fer aquesta persona ara mateix. */
export const nextFor = (i: Pick<Incident<string>, "orgId" | "status">, user: SessionUser) =>
  (["nova", "resolta"].includes(i.status) ? can(user.role, "gestiona") : mayAct(i, user)) ? NEXT[i.status] ?? "Obre-la" : "Obre-la";