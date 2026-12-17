import { HttpError, publicRoute } from "@/lib/api";
import { saveFile } from "@/lib/files";
import { createIncident, reportSchema } from "@/lib/incidents";
import { runPare } from "@/lib/pare";

export const POST = publicRoute({ limit: 12 }, async ({ req, s }) => {
  const form = await req.formData();
  if (form.get("web")) return { token: "REBUT" }; // camp parany: només l'omplen els robots
  let raw: unknown;
  try { raw = JSON.parse(String(form.get("data"))); } catch { throw new HttpError(400, "Dades no vàlides"); }
  const data = reportSchema.parse(raw);
  // La part pública no pot triar severitat, episodi ni hora
  Object.assign(data, { severity: null, eventId: null, occurredAt: null, title: "" });
  if (data.reporter.kind === "agent_ia") data.reporter.kind = "ciutadania";
  const photos = [];
  for (const f of form.getAll("photos").filter((x): x is File => x instanceof File && x.size > 0).slice(0, 3)) {
    const r = await saveFile(s, f, { kind: "foto" });
    photos.push({ id: r.id, name: r.name, by: "Qui avisa", at: new Date(), stage: "inicial" as const });
  }
  const i = await createIncident(s, data, { channel: form.get("via") === "qr" ? "qr" : "web", by: "Formulari", photos });
  // Si ja el teníem, el seguiment de qui avisa ho explica. L'avís ja està desat encara que el pare falli.
  await runPare(s, i._id).catch((e) => console.error("[pare]", i._id, e));
  return { token: i.token };
});