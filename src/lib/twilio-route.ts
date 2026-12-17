import "server-only";
import type { NextRequest } from "next/server";
import { HttpError } from "./api";
import { validTwilio } from "./twilio";

/** URL pública de l'aplicació, la que Twilio fa servir per cridar-nos i per signar. */
export function publicBase(req: NextRequest) {
  const fromEnv = (process.env.PUBLIC_URL ?? "").replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  return `${req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")}://${host}`;
}

/** Llegeix i comprova un webhook de Twilio. Sense TWILIO_AUTH_TOKEN no s'accepta res: una trucada falsa crearia avisos falsos. */
export async function twilioParams(req: NextRequest): Promise<Record<string, string>> {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) throw new HttpError(503, "Falta TWILIO_AUTH_TOKEN");
  const form = await req.formData();
  const p = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  const path = req.nextUrl.pathname + req.nextUrl.search;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  // La configurada, la que veu el servidor i les dues variants del protocol (darrere d'un proxy o en local)
  const urls = [`${publicBase(req)}${path}`, `https://${host}${path}`, `http://${host}${path}`, req.url];
  if (!validTwilio(req.headers.get("x-twilio-signature"), urls, p, token)) throw new HttpError(403, "La firma de Twilio no és vàlida");
  return p;
}

export const xml = (body: string) => new Response(body, { headers: { "content-type": "text/xml; charset=utf-8" } });
export function twilioError(e: unknown) {
  if (e instanceof HttpError) return new Response(e.message, { status: e.status });
  console.error("[twilio]", e);
  return new Response("Error", { status: 500 });
}
