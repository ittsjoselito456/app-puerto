import { z } from "zod";
import { rosmimanSchema } from "@/lib/rosmiman";
import { ingestSchema } from "@/lib/schemas";

/** Especificació generada a partir dels mateixos esquemes que validen les peticions. */
export async function GET() {
  const schema = (x: z.ZodType) => { const { $schema: _, ...rest } = z.toJSONSchema(x, { io: "input", unrepresentable: "any" }) as Record<string, unknown>; return rest; };
  const ingest = schema(ingestSchema), rosmiman = schema(rosmimanSchema);
  const json = (schema: object) => ({ "application/json": { schema } });
  const id = { name: "id", in: "path", required: true, schema: { type: "string" } };
  const ok = { 200: { description: "Correcte" }, 401: { description: "Clau d'API no vàlida" } };
  return Response.json({
    openapi: "3.1.0",
    info: { title: "Embat - API per a agents d'IA, sensors LoRa i ROSMIMAN", version: "1.1.0", description: "Els informes dels fills passen la barrera de protecció (validació amb 2 reintents) i el pare decideix; el SAC només revisa els casos dubtosos. Les lectures dels sensors LoRa alimenten el clima i les alertes predictives." },
    servers: [{ url: "/api/v1" }], security: [{ clau: [] }],
    components: { securitySchemes: { clau: { type: "http", scheme: "bearer" } }, schemas: { Informe: ingest, EstatRosmiman: rosmiman } },
    paths: {
      "/cataleg": { get: { summary: "Zones, impactes, fenòmens i severitats vàlids", responses: ok } },
      "/informes": {
        post: { summary: "Envia un informe", requestBody: { required: true, content: json({ $ref: "#/components/schemas/Informe" }) }, responses: { 201: { description: "Informe rebut. `decision` diu què n'ha fet el pare" }, 200: { description: "Ja s'havia rebut (mateix externalId)" }, 202: { description: "No ha passat la validació després de 2 reintents: el revisarà el SAC" }, 401: { description: "Clau d'API no vàlida" }, 422: { description: "No passa la barrera. `issues` diu què cal corregir i `retriesLeft` quants intents queden" } } },
        get: { summary: "Estat dels informes enviats", responses: ok },
      },
      "/informes/{id}/fotos": { post: { summary: "Adjunta fotos a un informe pendent", parameters: [id], requestBody: { content: { "multipart/form-data": { schema: { type: "object", properties: { fotos: { type: "array", items: { type: "string", format: "binary" } } } } } } }, responses: ok } },
      "/documents": { get: { summary: "Documents per processar", parameters: [{ name: "status", in: "query", schema: { enum: ["pendent", "en_proces", "processat", "error"] } }], responses: ok } },
      "/documents/{id}": { patch: { summary: "Canvia l'estat d'un document", parameters: [id], requestBody: { content: json({ type: "object", required: ["status"], properties: { status: { enum: ["en_proces", "processat", "error"] }, error: { type: "string" } } }) }, responses: ok } },
      "/documents/{id}/fitxer": { get: { summary: "Baixa el fitxer original", parameters: [id], responses: ok } },
      "/incidencies": { get: { summary: "Incidències obertes (sense dades personals)", responses: ok } },
      "/lectures": { post: { summary: "Lectures dels sensors LoRa: format de The Things Stack, de ChirpStack o genèric ({sensorId, at, values})", requestBody: { required: true, content: json({ oneOf: [{ type: "object" }, { type: "array", items: { type: "object" } }] }) }, responses: { 202: { description: "Lectures desades. `alerts` diu quines alertes han canviat" }, 422: { description: "Cap lectura vàlida" } } } },
      "/sensors": { get: { summary: "Sensors donats d'alta", responses: ok } },
      "/alertes": { get: { summary: "Alertes predictives (esquema propi)", parameters: [{ name: "estat", in: "query", schema: { enum: ["activa", "confirmada", "descartada"] } }], responses: ok } },
      "/rosmiman": { post: { summary: "Estat de les ordres a ROSMIMAN. Una ordre tancada deixa la incidència resolta", requestBody: { required: true, content: json({ $ref: "#/components/schemas/EstatRosmiman" }) }, responses: ok } },
    },
  });
}