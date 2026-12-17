import { route } from "@/lib/api";
import { callConfig, callsConfigured, callsOverview } from "@/lib/calls";
import { aiEnabled } from "@/lib/fill-ia";
export const GET = route({ perm: "gestiona" }, async ({ s, user, req }) => {
  const base = (process.env.PUBLIC_URL || req.nextUrl.origin).replace(/\/$/, "");
  const cfg = callConfig();
  return {
    calls: await callsOverview(s, user),
    config: { configured: callsConfigured(), ai: aiEnabled(), lang: cfg.lang, model: cfg.model, forward: !!cfg.forwardTo, voiceUrl: `${base}/api/telefon/entrada`, statusUrl: `${base}/api/telefon/estat` },
  };
});
