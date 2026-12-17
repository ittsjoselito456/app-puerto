import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ZodError, type ZodType } from "zod";
import { store, type Store } from "./db";
import { currentUser, sha256 } from "./auth";
import { can, type Permission } from "./domain";
import type { ApiKey, SessionUser } from "./types";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const notFound = (what = "No s'ha trobat") => new HttpError(404, what);

interface Base<B> { req: NextRequest; s: Store; body: B; params: Record<string, string>; query: URLSearchParams }
type RouteCtx = { params: Promise<Record<string, string>> };
type Handler = (req: NextRequest, ctx: RouteCtx) => Promise<Response>;

/** Només s'accepten escriptures fetes des de la mateixa web (evita CSRF). */
function sameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (!origin) return true; // clients que no són un navegador
  try { return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}

async function run<B>(req: NextRequest, ctx: RouteCtx, schema: ZodType<B> | undefined, fn: (b: Base<B>) => Promise<unknown>) {
  try {
    const s = await store();
    const params = (await ctx.params) ?? {}; // les rutes fixes no en tenen
    const base = { req, s, params, query: req.nextUrl.searchParams, body: undefined as B };
    // El cos es valida després dels permisos: `fn` crida parse() quan toca.
    const parse = async () => {
      if (!schema) return;
      let raw: unknown;
      try { raw = await req.json(); } catch { throw new HttpError(400, "El cos de la petició no és un JSON vàlid"); }
      base.body = schema.parse(raw);
    };
    const out = await fn(Object.assign(base, { parse }));
    return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) {
      const first = e.issues[0];
      return NextResponse.json({
        error: `Revisa el camp «${first?.path.join(".") || "cos"}»: ${first?.message}`,
        issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      }, { status: 422 });
    }
    const id = randomUUID().slice(0, 8);
    console.error(`[api ${id}] ${req.method} ${req.nextUrl.pathname}`, e);
    return NextResponse.json({ error: `S'ha produït un error al servidor (ref. ${id})` }, { status: 500 });
  }
}
const parseBody = (b: unknown) => (b as { parse: () => Promise<void> }).parse();

/** Ruta del tauler: exigeix sessió i, si cal, un permís. */
export function route<B = undefined>(
  opts: { perm?: Permission; body?: ZodType<B> },
  fn: (c: Base<B> & { user: SessionUser }) => Promise<unknown>,
): Handler {
  return (req, ctx) => run<B>(req, ctx, opts.body, async (b) => {
    if (!sameOrigin(req)) throw new HttpError(403, "Origen no permès");
    const user = await currentUser(b.s);
    if (!user) throw new HttpError(401, "La sessió ha caducat. Torna a entrar.");
    if (opts.perm && !can(user.role, opts.perm)) throw new HttpError(403, "El teu perfil no pot fer aquesta acció");
    await parseBody(b);
    return fn(Object.assign(b, { user }));
  });
}

/** Ruta oberta a la ciutadania, amb límit de peticions per adreça. */
export function publicRoute<B = undefined>(
  opts: { body?: ZodType<B>; limit?: number },
  fn: (c: Base<B>) => Promise<unknown>,
): Handler {
  return (req, ctx) => run<B>(req, ctx, opts.body, async (b) => {
    if (!sameOrigin(req)) throw new HttpError(403, "Origen no permès");
    if (opts.limit) rateLimit(`${Object.values(b.params).reduce((p, v) => p.replace(encodeURIComponent(v), "*"), req.nextUrl.pathname)}:${clientIp(req)}`, opts.limit);
    await parseBody(b);
    return fn(b);
  });
}

/** Ruta per a sistemes externs i agents d'IA: exigeix una clau d'API. */
export function agentRoute<B = undefined>(
  opts: { body?: ZodType<B> },
  fn: (c: Base<B> & { key: ApiKey }) => Promise<unknown>,
): Handler {
  return (req, ctx) => run<B>(req, ctx, opts.body, async (b) => {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim() || req.headers.get("x-api-key") || "";
    if (!token) throw new HttpError(401, "Falta la clau d'API (capçalera Authorization: Bearer ...)");
    const key = await b.s.apiKeys.findOneAndUpdate(
      { hash: sha256(token), revokedAt: null }, { $set: { lastUsedAt: new Date() }, $inc: { calls: 1 } }, { returnDocument: "after" },
    );
    if (!key) throw new HttpError(401, "Clau d'API no vàlida o revocada");
    rateLimit(`key:${key._id}`, 120);
    await parseBody(b);
    return fn(Object.assign(b, { key }));
  });
}

const hits = new Map<string, number[]>();
/** Límit per minut en memòria (una sola instància). */
export function rateLimit(key: string, perMinute: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= perMinute) throw new HttpError(429, "Massa peticions seguides. Espera un minut i torna-ho a provar.");
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 60_000) hits.delete(k);
}
function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function audit(s: Store, user: SessionUser | string, action: string, target: string, detail = "") {
  await s.audit.insertOne({
    _id: randomUUID(), at: new Date(), by: typeof user === "string" ? user : user.name,
    userId: typeof user === "string" ? null : user._id, action, target, detail,
  });
}