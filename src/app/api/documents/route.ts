import { randomUUID } from "node:crypto";
import { HttpError, audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
import { saveFile } from "@/lib/files";
import type { IngestDocument } from "@/lib/types";

/** Puja un informe a la cua que llegiran els agents d'IA. */
export const POST = route({ perm: "actualitza" }, async ({ req, s, user }) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new HttpError(422, "Tria un fitxer");
  const f = await saveFile(s, file, { kind: "document", maxMb: 25 });
  const doc: IngestDocument = {
    _id: randomUUID(), fileId: f.id, name: f.name, type: f.type, size: f.size, note: String(form.get("note") ?? "").slice(0, 500),
    status: "pendent", by: user.name, at: new Date(), claimedBy: null, claimedAt: null, results: 0, error: "",
  };
  await s.documents.insertOne(doc);
  await audit(s, user, "document.puja", doc._id, doc.name);
  publish({ topic: "safata" });
  const hook = process.env.AI_WEBHOOK_URL;
  if (hook) {
    // Avisa l'agent sense fer esperar qui puja el fitxer
    fetch(hook, {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { "content-type": "application/json", ...(process.env.AI_WEBHOOK_SECRET ? { authorization: `Bearer ${process.env.AI_WEBHOOK_SECRET}` } : {}) },
      body: JSON.stringify({ event: "document.pendent", documentId: doc._id, name: doc.name, type: doc.type, size: doc.size }),
    }).catch((e) => console.error("[webhook IA]", e instanceof Error ? e.message : e));
  }
  return doc;
});