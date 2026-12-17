import { NextResponse } from "next/server";
import { HttpError, agentRoute } from "@/lib/api";
import { ingestReadings } from "@/lib/mare";

/**
 * Lectures dels sensors LoRa (la mare). Hi apunta la integració HTTP del servidor de xarxa
 * (The Things Stack o ChirpStack) amb la capçalera Authorization: Bearer <clau>.
 */
export const POST = agentRoute({}, async ({ req, s }) => {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new HttpError(400, "El cos de la petició no és un JSON vàlid"); }
  const r = await ingestReadings(s, raw);
  return NextResponse.json(r, { status: r.accepted || r.duplicates ? 202 : 422 });
});
