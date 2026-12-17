import "server-only";
import writeXlsx from "write-excel-file/node";
import { ECON_TYPES, IMPACTS, PHENOMENA, SEVERITIES } from "./domain";
import type { ClimateEvent, Incident, WorkOrder, Zone } from "./types";

const TZ = "Europe/Madrid";
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ }) : "");
const hour = (d: Date | null | undefined) => (d ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "");

/**
 * Bloc 2: primer les mesures que el pare ha completat amb fonts fixes (valor, font i hora); si no n'hi ha,
 * les de l'episodi; i, al final, el que deia l'avís, marcat com a tal.
 */
function params(i: Incident, e?: ClimateEvent) {
  const pdeOf = (key: string) => { const [ph, k] = key.split("."); return PHENOMENA[ph as keyof typeof PHENOMENA]?.params.find((x) => x.k === k)?.pde ?? key; };
  const measured = (i.climate?.values ?? []).map((v) => `${pdeOf(v.param)}: ${v.value}${v.unit ? ` ${v.unit}` : ""} (${v.source}${v.source === "LoRa" ? ` ${v.sourceId}` : ""}, ${hour(v.at)})`);
  const fromEvent = !measured.length && e ? PHENOMENA[e.phenomenon].params.filter((x) => e.params[x.k]).map((x) => `${x.pde}: ${e.params[x.k]}${x.unit ? ` ${x.unit}` : ""} (episodio)`) : [];
  const reported = Object.entries(i.climate?.reported ?? {}).map(([k, v]) => `${k}: ${v} (según el aviso)`);
  return [...measured, ...fromEvent, ...reported].join("; ");
}

/** Registre d'impactes amb els camps de Puertos del Estado, en castellà i en el mateix ordre. */
export async function pdeWorkbook(incidents: Incident[], events: ClimateEvent[], zones: Zone[]) {
  const ev = new Map(events.map((e) => [e._id, e])), zn = new Map(zones.map((z) => [z._id, z]));
  const S1 = "1. Identificación informante/evento", S2 = "2. Caracterización del evento", S4 = "4. Impacto observado", S6 = "6. Evidencia";
  type Col = { section: string; name: string; width: number; get: (i: Incident, e?: ClimateEvent) => string | number };
  const cols: Col[] = [
    { section: S1, name: "Responsable del registro", width: 26, get: (_, e) => e?.responsible ?? "Servei d'Atenció al Client" },
    { section: S1, name: "Fecha del registro", width: 14, get: (i) => day(i.registeredAt) },
    { section: S1, name: "ID evento", width: 15, get: (i) => i.eventId ?? "" },
    { section: S1, name: "ID impacto", width: 16, get: (i) => i._id },
    { section: S1, name: "Autoridad Portuaria", width: 18, get: () => "Tarragona" },
    { section: S1, name: "Zona o coordenadas", width: 40, get: (i) => `${zn.get(i.zoneId)?.name ?? i.zoneId} (${i.loc.coordinates[1].toFixed(5)}, ${i.loc.coordinates[0].toFixed(5)})` },
    { section: S1, name: "Fecha inicio evento", width: 16, get: (i, e) => day(e?.start ?? i.createdAt) },
    { section: S1, name: "Fecha fin evento", width: 16, get: (i, e) => day(e ? e.end : i.resolvedAt) },
    { section: S1, name: "Hora inicio evento", width: 16, get: (i, e) => hour(e?.start ?? i.createdAt) },
    { section: S1, name: "Hora fin evento", width: 16, get: (i, e) => hour(e ? e.end : i.resolvedAt) },
    { section: S2, name: "Variable climática", width: 20, get: (i) => (i.phenomenon ? PHENOMENA[i.phenomenon].pde : "") },
    { section: S2, name: "Parámetros", width: 56, get: params },
    { section: S4, name: "Descripción del impacto físico", width: 60, get: (i) => `${IMPACTS[i.impact].label}. ${i.description || i.title}` },
    { section: S4, name: "Tipo de impacto económico", width: 30, get: (i) => ECON_TYPES[i.econ.type].pde },
    { section: S4, name: "Coste estimado (EUR)", width: 18, get: (i) => i.econ.cost ?? "" },
    { section: S4, name: "Severidad del impacto", width: 18, get: (i) => SEVERITIES[i.severity].pde },
    { section: S6, name: "Fotografías", width: 12, get: (i) => i.photos.length },
    { section: S6, name: "Evidencia", width: 50, get: (i) => [i.resolution, i.ai?.sources?.length ? `Fuentes: ${i.ai.sources.join(", ")}` : ""].filter(Boolean).join(". ") },
  ];
  let last = "";
  const top = cols.map((c) => {
    const value = c.section === last ? "" : c.section;
    last = c.section;
    return { value, fontWeight: "bold" as const, backgroundColor: "#22378B", textColor: "#FFFFFF" };
  });
  const names = cols.map((c) => ({ value: c.name, fontWeight: "bold" as const, backgroundColor: "#E6E9F5" }));
  const rows = incidents.map((i) => cols.map((c) => {
    const v = c.get(i, i.eventId ? ev.get(i.eventId) : undefined);
    return typeof v === "number" ? { value: v } : { value: v, wrap: true, alignVertical: "top" as const };
  }));
  return writeXlsx([top, names, ...rows], { columns: cols.map((c) => ({ width: c.width })), sheet: "Registro de impactos", stickyRowsCount: 2 }).toBuffer();
}

/** Evita que l'Excel interpreti com a fórmula un text que ha escrit la ciutadania. */
const csvCell = (v: unknown) => {
  let t = v == null ? "" : String(v).replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(t) && typeof v !== "number") t = `'${t}`;
  return `"${t.replaceAll('"', '""')}"`;
};
const BOM = String.fromCharCode(0xfeff); // l'Excel el necessita per llegir bé els accents

/** Fitxer d'intercanvi amb ROSMIMAN: una fila per ordre de treball. */
export function rosmimanCsv(orders: WorkOrder[], incidents: Map<string, Incident>, zones: Map<string, Zone>, orgs: Map<string, string>) {
  const head = ["OT_EMBAT", "REF_ROSMIMAN", "INCIDENCIA", "TITULO", "DESCRIPCION", "TIPO", "PRIORIDAD", "UBICACION", "LATITUD", "LONGITUD", "RESPONSABLE", "EQUIPO", "ESTADO", "FECHA_ALTA", "FECHA_LIMITE", "HORAS", "COSTE_EUR"];
  const rows = orders.map((o) => {
    const i = incidents.get(o.incidentId);
    return [o._id, o.rosmiman.ref, o.incidentId, o.title, i?.description, i ? IMPACTS[i.impact].label : "", o.priority, zones.get(o.zoneId)?.name ?? o.zoneId,
      i?.loc.coordinates[1], i?.loc.coordinates[0], orgs.get(o.orgId) ?? o.orgId, o.crew, o.status, o.createdAt.toISOString(), i?.dueResolve.toISOString(), o.hours, o.cost];
  });
  return BOM + [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
}