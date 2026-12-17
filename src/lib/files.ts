import "server-only";
import { ObjectId } from "mongodb";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { HttpError } from "./api";
import type { Store } from "./db";

const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8],
  ["image/png", (b) => b.subarray(0, 4).toString("hex") === "89504e47"],
  ["image/webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
  ["application/pdf", (b) => b.subarray(0, 5).toString() === "%PDF-"],
];
/** El tipus es decideix pel contingut real del fitxer, no pel nom ni per la capçalera. */
export const sniff = (b: Buffer) => SIGNATURES.find(([, f]) => f(b))?.[0] ?? null;

export async function saveFile(s: Store, file: File, opts: { kind: "foto" | "document"; maxMb?: number }) {
  const max = opts.maxMb ?? 10;
  if (file.size > max * 1024 * 1024) throw new HttpError(413, `El fitxer supera els ${max} MB`);
  const buf = Buffer.from(await file.arrayBuffer());
  let type = sniff(buf);
  if (opts.kind === "foto" && !type?.startsWith("image/")) throw new HttpError(415, "La foto ha de ser JPG, PNG o WebP");
  if (opts.kind === "document" && !type) {
    const textual = /\.(txt|csv|json|eml|md)$/i.test(file.name) && !buf.subarray(0, 4000).includes(0);
    const office = /\.(docx|xlsx)$/i.test(file.name) && buf.subarray(0, 2).toString() === "PK";
    if (!textual && !office) throw new HttpError(415, "Format no admès. Fes servir PDF, imatge, Word, Excel, CSV o text.");
    type = office ? "application/octet-stream" : "text/plain";
  }
  const name = file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-120) || "fitxer";
  const id = new ObjectId();
  await pipeline(Readable.from([buf]), s.bucket.openUploadStreamWithId(id, name, { metadata: { type, kind: opts.kind } }));
  return { id: id.toHexString(), name, type: type!, size: buf.length };
}

export async function sendFile(s: Store, id: string) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Fitxer no trobat");
  const _id = new ObjectId(id);
  const meta = await s.bucket.find({ _id }).next();
  if (!meta) throw new HttpError(404, "Fitxer no trobat");
  const type = String(meta.metadata?.type ?? "application/octet-stream");
  const inline = type.startsWith("image/") || type === "application/pdf";
  return new Response(Readable.toWeb(s.bucket.openDownloadStream(_id)) as ReadableStream, {
    headers: {
      "content-type": type, "content-length": String(meta.length), "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(meta.filename)}`,
    },
  });
}