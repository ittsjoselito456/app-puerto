import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import type { SessionUser } from "./types";
import type { Store } from "./db";

const scryptAsync = promisify(scrypt) as (p: string, s: string, n: number) => Promise<Buffer>;
export const COOKIE = "embat_sessio";
const HOURS = 12;

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = await scryptAsync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** El navegador guarda un testimoni aleatori; la base de dades només en guarda l'empremta. */
export async function startSession(s: Store, userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + HOURS * 3600_000);
  await s.sessions.insertOne({ _id: sha256(token), userId, createdAt: new Date(), expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", expires: expiresAt,
    secure: (process.env.PUBLIC_URL ?? "").startsWith("https://"),
  });
}
export async function endSession(s: Store) {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await s.sessions.deleteOne({ _id: sha256(token) });
  jar.delete(COOKIE);
}
export async function currentUser(s: Store): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const ses = await s.sessions.findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } });
  if (!ses) return null;
  return s.users.findOne({ _id: ses.userId, active: true }, { projection: { name: 1, email: 1, role: 1, orgId: 1 } }) as Promise<SessionUser | null>;
}