import type { NextRequest } from "next/server";
import { purgeCalls } from "@/lib/calls";
import { getSettings, store } from "@/lib/db";
import { purgePersonalData } from "@/lib/incidents";
import { expireAlerts } from "@/lib/mare";
import { getWeather } from "@/lib/weather";

/**
 * Tasques periòdiques per a Vercel Cron (vercel.json), que no pot mantenir temporitzadors com un servidor normal:
 * esborrar dades personals antigues, tancar alertes caducades i refrescar la previsió.
 * Vercel envia «Authorization: Bearer <CRON_SECRET>». Sense CRON_SECRET no s'executa.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("No autoritzat", { status: 401 });
  const s = await store();
  const settings = await getSettings(s);
  const [avisos, trucades, alertes] = [await purgePersonalData(s, settings), await purgeCalls(s, settings.retentionDays), await expireAlerts(s)];
  await getWeather(s).catch(() => null);
  return Response.json({ ok: true, avisosAnonimitzats: avisos, trucadesEsborrades: trucades, alertesDescartades: alertes });
}
