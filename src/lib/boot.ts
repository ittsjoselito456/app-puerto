import "server-only";
import { ensureIndexes, getSettings, store } from "./db";
import { purgeCalls } from "./calls";
import { migrateReporters, purgePersonalData } from "./incidents";
import { expireAlerts } from "./mare";
import { seedBase, seedDemo } from "./seed";
import { getWeather } from "./weather";

/** S'executa un cop en arrencar el servidor: prepara la base de dades i les tasques periòdiques. */
export async function boot() {
  const serverless = !!process.env.VERCEL; // a Vercel les tasques periòdiques les fa Vercel Cron (/api/cron)
  const tries = serverless ? 3 : 20;
  for (let i = 1; ; i++) {
    try {
      const s = await store();
      await ensureIndexes(s);
      const moved = await migrateReporters(s); // RGPD: dades de qui avisa a una col·lecció separada
      if (moved) console.log(`[arrencada] ${moved} avisos antics: dades personals traslladades a la col·lecció separada`);
      await seedBase(s);
      if (process.env.DEMO_MODE === "true") await seedDemo(s);
      else if (!(await s.users.countDocuments({ role: "admin", active: true, demo: { $ne: true } }))) console.error("[arrencada] Encara no hi pot entrar ningú: omple ADMIN_EMAIL i ADMIN_PASSWORD (10 caràcters o més) al fitxer .env i torna a engegar.");
      break;
    } catch (e) {
      if (i >= tries) { console.error("[arrencada] No s'ha pogut preparar la base de dades:", e); return; }
      console.warn(`[arrencada] Esperant MongoDB (${i}/${tries})...`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  console.log("[arrencada] Base de dades a punt");
  if (serverless) return;
  const daily = async () => { const s = await store(); const st = await getSettings(s); await purgePersonalData(s, st); await purgeCalls(s, st.retentionDays); };
  const meteo = async () => { await getWeather(await store()); };
  const alerts = async () => { await expireAlerts(await store()); }; // finestres acabades sense impactes -> descartades
  const safe = (f: () => Promise<void>) => () => f().catch((e) => console.error("[tasca]", e));
  safe(daily)(); safe(meteo)(); safe(alerts)();
  setInterval(safe(daily), 24 * 3600_000).unref();
  setInterval(safe(meteo), 15 * 60_000).unref();
  setInterval(safe(alerts), 10 * 60_000).unref();
}