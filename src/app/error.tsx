"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="grid justify-items-center gap-3"><h1 className="text-2xl">Aquesta pantalla no s'ha pogut carregar</h1><p className="text-muted">Pot ser que la base de dades estigui arrencant.</p><Button variant="primary" onClick={reset}>Torna-ho a provar</Button></div></main>;
}