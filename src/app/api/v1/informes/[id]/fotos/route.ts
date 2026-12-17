import { HttpError, agentRoute, notFound } from "@/lib/api";
import { saveFile } from "@/lib/files";
export const POST = agentRoute({}, async ({ req, s, key, params }) => {
  const it = await s.inbox.findOne({ _id: params.id, keyId: key._id });
  if (!it) throw notFound("No s'ha trobat l'informe");
  if (it.status !== "pendent") throw new HttpError(409, "L'informe ja s'ha revisat");
  const files = (await req.formData()).getAll("fotos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5);
  if (!files.length) throw new HttpError(422, "Envia com a mínim un fitxer al camp «fotos»");
  if (it.photos.length + files.length > 10) throw new HttpError(422, "Màxim 10 fotos per informe");
  const ids: string[] = [];
  for (const f of files) ids.push((await saveFile(s, f, { kind: "foto" })).id);
  await s.inbox.updateOne({ _id: it._id }, { $push: { photos: { $each: ids } } });
  return { photos: ids };
});