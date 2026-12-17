import { HttpError, route } from "@/lib/api";
import { ingest, ingestSchema } from "@/lib/inbox";

/** Informe de prova, per veure el circuit abans de connectar cap agent real. */
export const POST = route({ perm: "gestiona" }, async ({ s }) => {
  if (process.env.DEMO_MODE !== "true") throw new HttpError(404, "El mode demostració està desactivat");
  const b = ingestSchema.parse({
    agent: "Informe d'exemple", confidence: 0.82, impact: "electric", phenomenon: "vent", severity: 3, blocks: true, zoneId: "moll-reus",
    description: "Cable elèctric despenjat per una ratxa de vent a l'entrada de la nau. El pas de carretons està tallat.", place: "Entrada est de la nau 4",
    occurredAt: new Date(Date.now() - 18 * 60_000).toISOString(), channel: "correu", sources: ["correu:exemple-nau4@demo.local"],
    rawText: "Bon dia, sóc de la nau 4 del Moll de Reus. Fa una estona el vent ha fet caure un cable de la façana i ara els carretons no poden passar. No hi ha ningú ferit però convindria que vingués algú aviat. Gràcies.",
  });
  return ingest(s, b, null, true);
});