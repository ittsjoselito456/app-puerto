"use client";
import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/icons";
import { Button, Field, useAction } from "@/components/ui";
import { api } from "@/lib/client";
import { APP_NAME, ROLES, type RoleId } from "@/lib/domain";
import { SILUETA } from "@/lib/silueta";

interface Demo { demo: boolean; users: { _id: string; name: string; email: string; role: RoleId }[] }

export default function Entra() {
  const router = useRouter();
  const { busy, run } = useAction();
  const [demo, setDemo] = useState<Demo | null>(null);
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  useEffect(() => { api<Demo>("/api/auth/demo").then(setDemo).catch(() => setDemo({ demo: false, users: [] })); }, []);
  const go = async (fn: () => Promise<unknown>) => { if (await run(fn)) { router.push("/"); router.refresh(); } };
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.15fr)_minmax(420px,1fr)]">
      <section className="relative isolate flex min-h-64 flex-col justify-between overflow-hidden bg-[#1b2c74] p-7 text-white lg:p-12">
        <svg viewBox={`0 0 ${SILUETA.w} ${SILUETA.h}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-10 h-full w-full" aria-hidden>
          <rect width="100%" height="100%" fill="#1b2c74" /><path d={SILUETA.terra} fill="#2d429b" /><path d={SILUETA.molls} fill="#4259b8" />
        </svg>
        <div className="flex items-center gap-3.5"><Logo size={42} /><span className="text-[1.9rem] font-bold [font-stretch:112%]">{APP_NAME}</span></div>
        <div className="max-w-xl"><h1 className="text-[clamp(2.1rem,4.4vw,3.6rem)] leading-[1.03]">Quan arriba el temporal, tothom al mateix mapa</h1><p className="mt-4 text-[1.15rem] text-[#d5dcfa]">Avisos, equips i recuperació del Port de Tarragona en un sol lloc.</p></div>
      </section>
      <section className="grid content-center gap-7 p-6 sm:p-12">
        {demo?.demo && (
          <div className="grid gap-3">
            <div><h2 className="text-[1.5rem]">Entra a la demostració</h2><p className="text-muted">Tria un perfil. Cadascú veu el que li pertoca.</p></div>
            <ul className="grid gap-2">{demo.users.map((u) => <li key={u._id}><button type="button" disabled={busy} onClick={() => go(() => api("/api/auth/demo", { body: { email: u.email } }))} className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left hover:border-brand hover:bg-brand-soft disabled:opacity-60"><span className="flex-1"><b className="block font-semibold">{u.name}</b><span className="text-[.93rem] text-muted">{ROLES[u.role].help}</span></span><ChevronRight size={18} className="text-muted" /></button></li>)}</ul>
          </div>
        )}
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); go(() => api("/api/auth/login", { body: { email, password } })); }}>
          <h2 className={demo?.demo ? "border-t border-line pt-6 text-[1.1rem]" : "text-[1.5rem]"}>{demo?.demo ? "O entra amb el teu compte" : "Entra al tauler"}</h2>
          <Field label="Correu">{(id) => <input id={id} type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Field label="Contrasenya">{(id) => <input id={id} type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Button type="submit" variant={demo?.demo ? "plain" : "primary"} busy={busy}>Entra</Button>
        </form>
        <p><Link href="/avisa" className="inline-flex items-center gap-1.5 font-semibold text-brand underline underline-offset-3">Només vull avisar d'una incidència<ArrowRight size={16} /></Link></p>
      </section>
    </main>
  );
}
