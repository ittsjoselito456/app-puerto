"use client";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app";
import { ZoneSelect } from "@/components/incident-forms";
import { Logo } from "@/components/icons";
import { Button } from "@/components/ui";
import { APP_NAME } from "@/lib/domain";

/** Cartell per penjar a cada zona: s'escaneja i el formulari ja sap on ets. */
export default function Cartells() {
  const { zones, publicUrl } = useApp();
  const [id, setId] = useState(zones[0]._id);
  const [svg, setSvg] = useState("");
  const z = zones.find((x) => x._id === id);
  const url = `${publicUrl}/avisa?zona=${id}&via=qr`;
  useEffect(() => { let on = true; QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#151a33", light: "#ffffff" } }).then((s) => { if (on) setSvg(s); }); return () => { on = false; }; }, [url]);
  return (
    <div className="mx-auto max-w-2xl">
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
        <Link href="/configuracio" className="inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft size={16} />Configuració</Link>
        <div className="flex flex-wrap items-center gap-2"><label htmlFor="zona-cartell" className="sr-only">Zona del cartell</label><div className="w-64"><ZoneSelect id="zona-cartell" value={id} onChange={(v) => v && setId(v)} /></div><Button variant="primary" onClick={() => window.print()}><Printer size={17} />Imprimeix</Button></div>
      </div>
      {publicUrl.includes("localhost") && <p className="no-print mb-4 rounded-lg bg-warn-soft p-3 text-warn">Aquest codi apunta a localhost i un mòbil no hi podrà entrar. Posa l'adreça real a la variable PUBLIC_URL.</p>}
      <article className="overflow-hidden rounded-3xl border border-line bg-white text-[#151a33] print:rounded-none print:border-0">
        <header className="bg-[#1b2c74] px-10 pt-9 pb-8 text-white [print-color-adjust:exact]"><div className="flex items-center gap-3"><Logo size={38} /><span className="text-2xl font-bold">{APP_NAME}</span></div><h1 className="mt-7 text-[3.2rem] leading-[1.02]">Has vist alguna cosa que no va bé?</h1><p className="mt-3 text-[1.35rem] text-[#d5dcfa]">Arbres caiguts, aigua al pas, cables, calor... Avisa en un minut, sense registrar-te.</p></header>
        <div className="grid items-center gap-8 p-10 sm:grid-cols-[15rem_minmax(0,1fr)]"><div aria-label={`Codi QR per avisar des de ${z?.name}`} role="img" className="w-full [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} /><div><p className="text-[1.1rem] text-[#5a6078]">Ets a</p><p className="text-[1.9rem] leading-tight font-bold">{z?.name}</p><ol className="mt-5 grid gap-2 text-[1.15rem]"><li><b>1.</b> Escaneja el codi</li><li><b>2.</b> Digues què passa</li><li><b>3.</b> Segueix com s'arregla</li></ol></div></div>
        <footer className="border-t border-[#dfe1e8] px-10 py-5 text-[1.1rem] font-semibold text-[#b02020]">Si algú està en perill, truca primer al 112.</footer>
      </article>
    </div>
  );
}
