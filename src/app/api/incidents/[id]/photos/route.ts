import { HttpError, route } from "@/lib/api";
import { publish } from "@/lib/bus";
import { saveFile } from "@/lib/files";
import { getIncident } from "@/lib/incidents";

export const POST = route({ perm: "actualitza" }, async ({ req, s, user, params }) => {
  const i = await getIncident(s, params.id, user);
  const form = await req.formData();
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5);
  if (!files.length) throw new HttpError(422, "No has triat cap foto");
  if (i.photos.length + files.length > 20) throw new HttpError(422, "Màxim 20 fotos per incidència");
  const stage = form.get("stage") === "resolucio" ? "resolucio" as const : "inicial" as const;
  const photos = [];
  for (const f of files) { const r = await saveFile(s, f, { kind: "foto" }); photos.push({ id: r.id, name: r.name, by: user.name, at: new Date(), stage }); }
  await s.incidents.updateOne({ _id: i._id }, {
    $push: { photos: { $each: photos }, timeline: { at: new Date(), by: user.name, kind: "nota", text: photos.length > 1 ? `${photos.length} fotos afegides` : "Foto afegida" } },
    $set: { updatedAt: new Date() },
  });
  publish({ topic: "incidencies", id: i._id });
  return { photos };
});