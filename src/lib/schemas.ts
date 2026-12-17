/**
 * Contractes d'entrada (barrera de protecció). Sense dependències del servidor: es fan servir a l'API,
 * a l'especificació OpenAPI i als tests. Són l'equivalent en TypeScript dels models Pydantic dels agents
 * (agents/python/esquema_informe.py): si en canvieu un, canvieu l'altre.
 */
import { z } from "zod";
import { ECON_TYPES, IMPACT_IDS, PHENOMENON_IDS, type EconId } from "./domain.ts";

export const severitySchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
export const impactSchema = z.enum(IMPACT_IDS);
export const phenomenonSchema = z.enum(PHENOMENON_IDS);
export const econSchema = z.enum(Object.keys(ECON_TYPES) as [EconId, ...EconId[]]);
const text = (max: number) => z.string().trim().max(max);

/** Camps mínims i estàndard per a qualsevol avís, vingui d'on vingui. */
export const reportSchema = z.object({
  impact: impactSchema,
  lat: z.number().min(40.9).max(41.3).nullish(),
  lon: z.number().min(1).max(1.5).nullish(),
  zoneId: text(60).nullish(),
  place: text(160).default(""),
  title: text(120).default(""),
  description: text(2000).default(""),
  danger: z.boolean().default(false),
  blocks: z.boolean().default(false),
  phenomenon: phenomenonSchema.nullish(),
  severity: severitySchema.nullish(),
  eventId: text(30).nullish(),
  occurredAt: z.coerce.date().nullish(),
  reporter: z.object({
    kind: z.enum(["ciutadania", "treballador", "apt", "agent_ia"]).default("ciutadania"),
    name: text(80).default(""), contact: text(120).default(""), lang: text(5).default("ca"),
  }).default({ kind: "ciutadania", name: "", contact: "", lang: "ca" }),
});
export type ReportInput = z.infer<typeof reportSchema>;

/** Canals d'origen que pot declarar un fill (agent): per on va arribar l'avís original. */
export const AGENT_CHANNELS = ["telefon", "correu", "web"] as const;

/**
 * Esquema comú = Excel de Puertos del Estado (blocs 1, 2, 4 i 6) + camps de control
 * (canal, hora de recepció, text original, confiança, fonts; l'OT s'hi afegeix quan es crea).
 * Només `description` és obligatori: el que falti ho completa el pare o una persona.
 */
export const ingestSchema = z.object({
  // Camps de control
  externalId: text(120).min(1).optional().describe("Identificador propi de l'agent. Si es repeteix, no es duplica. Serveix també per comptar els intents."),
  documentId: text(60).optional().describe("Document de la cua d'on surt l'informe."),
  agent: text(80).optional().describe("Nom de l'agent o assistent."),
  channel: z.enum(AGENT_CHANNELS).optional().describe("Canal per on va arribar l'avís original: telefon (trucada), correu o web."),
  receivedAt: z.iso.datetime({ offset: true }).nullish().describe("Hora de recepció de l'avís original al port (ISO 8601). Els terminis compten des d'aquí."),
  confidence: z.number().min(0).max(1).default(0.5).describe("Seguretat de l'agent en les dades extretes (0-1)."),
  rawText: text(20000).default("").describe("Text original (transcripció o correu net), perquè una persona el pugui contrastar."),
  sources: z.array(text(200)).max(20).default([]).describe("Fonts d'on surt l'informe: id del correu, noms d'adjunts, id de la trucada..."),
  // Bloc 1 i 4: impacte observat
  description: text(2000).min(3).describe("Què ha passat, en una o dues frases."),
  title: text(120).default(""),
  impact: impactSchema.optional().describe("Tipus d'impacte."),
  severity: severitySchema.nullish().describe("Severitat de Puertos del Estado, d'1 (molt baixa) a 5 (molt alta)."),
  danger: z.boolean().default(false).describe("Hi ha perill per a les persones."),
  blocks: z.boolean().default(false).describe("Talla el pas o atura l'activitat."),
  zoneId: text(60).nullish().describe("Zona del port, de la llista tancada (vegeu /api/v1/cataleg)."),
  lat: z.number().min(40.9).max(41.3).nullish(), lon: z.number().min(1).max(1.5).nullish(),
  place: text(160).default("").describe("Lloc concret en paraules."),
  occurredAt: z.iso.datetime({ offset: true }).nullish().describe("Quan va passar (ISO 8601)."),
  econ: z.object({ type: econSchema, cost: z.number().min(0).nullable().default(null) }).nullish(),
  // Bloc 2: caracterització (el pare la completa amb fonts fixes; això és el que diu el text)
  phenomenon: phenomenonSchema.nullish().describe("Fenomen meteorològic que l'ha causat."),
  params: z.record(text(40), text(60)).default({}).describe("Paràmetres del fenomen que diu el text (ratxa, alcada...). El pare hi afegeix les mesures de fonts fixes."),
});
export type IngestInput = z.infer<typeof ingestSchema>;
export interface Issue { path: string; message: string }

/**
 * Quan un informe no passa la barrera després de tots els intents, es rescata el que sí que és vàlid
 * camp per camp i la resta queda per al SAC. Mai s'inventa res.
 */
export function salvage(raw: unknown): { data: IngestInput; dropped: string[] } {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const [k, field] of Object.entries(ingestSchema.shape)) {
    const r = (field as z.ZodType).safeParse(obj[k]);
    if (r.success) { if (r.data !== undefined) out[k] = r.data; } else dropped.push(k);
  }
  if (typeof out.description !== "string" || out.description.length < 3) {
    const fallback = typeof obj.rawText === "string" ? obj.rawText : typeof obj.description === "string" ? obj.description : "";
    out.description = fallback.trim().slice(0, 300) || "(Sense descripció vàlida: cal llegir el text original)";
  }
  return { data: out as IngestInput, dropped };
}

export const issuesOf = (e: z.ZodError): Issue[] => e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
