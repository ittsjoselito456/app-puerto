import { store } from "@/lib/db";
export async function GET() {
  try {
    await (await store()).db.command({ ping: 1 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: "Sense connexió amb la base de dades" }, { status: 503 });
  }
}