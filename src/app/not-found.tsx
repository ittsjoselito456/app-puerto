import Link from "next/link";
export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="grid gap-3"><h1 className="text-3xl">Aquesta pàgina no existeix</h1><p className="text-muted">Pot ser que l'enllaç sigui antic.</p><p><Link href="/" className="font-semibold text-brand underline">Torna a l'inici</Link></p></div></main>;
}