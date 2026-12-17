/**
 * FILL TRUCADA sense IA: del text que diu qui truca (català o castellà) treu tipus, zona de la llista tancada,
 * fenomen, perill i si talla el pas. Serveix per omplir el formulari del SAC mentre parla i com a reserva
 * quan no hi ha model d'IA. Si dubta (dues zones, cap paraula clara), ho deixa buit: no s'inventa res.
 */
import type { ImpactId, PhenomenonId } from "./domain.ts";

export const plain = (t: string) => ` ${t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Com en diu la gent cada zona, en català i en castellà (sense accents). */
export const ZONE_ALIASES: Record<string, string[]> = {
  "moll-costa": ["moll de costa", "muelle de costa", "tinglado", "tinglados"],
  serrallo: ["serrallo", "moll de pescadors", "muelle de pescadores", "llotja", "lonja"],
  "port-esportiu": ["port esportiu", "puerto deportivo"],
  "passeig-independencia": ["passeig de la independencia", "passeig independencia", "paseo de la independencia", "paseo independencia"],
  "ponts-petxina": ["ponts petxina", "ponts de la petxina", "petxina", "pechina", "puentes petxina"],
  "acces-eix": ["eix transversal", "eje transversal", "acces eix", "acceso eje"],
  "acces-llevant": ["acces llevant", "acces de llevant", "acceso levante", "acceso de levante"],
  "dic-llevant": ["dic de llevant", "dique de levante", "dic llevant"],
  "moll-lleida": ["moll de lleida", "muelle de lleida", "muelle de lerida"],
  "moll-arago": ["moll d arago", "moll de arago", "muelle de aragon"],
  "moll-reus": ["moll de reus", "muelle de reus"],
  "moll-rioja": ["moll de la rioja", "muelle de la rioja", "moll rioja", "muelle rioja"],
  "moll-castella": ["moll de castella", "muelle de castilla", "moll castella"],
  "moll-navarra": ["moll de navarra", "muelle de navarra"],
  "moll-catalunya": ["moll de catalunya", "muelle de cataluna"],
  "moll-quimica": ["moll de la quimica", "muelle de la quimica", "moll quimic", "muelle quimico"],
  "moll-galicia": ["moll de galicia", "muelle de galicia"],
  "moll-cantabria": ["moll de cantabria", "muelle de cantabria"],
  "moll-andalusia": ["moll d andalusia", "moll de andalusia", "muelle de andalucia"],
};

type Words = Record<string, string[]>;
const IMPACT_WORDS: Words = {
  arbre: ["arbre", "arbres", "pi", "pins", "branca", "branques", "palmera", "arbol", "arboles", "rama", "ramas"],
  inundacio: ["inundat", "inundada", "inundacio", "negat", "bassal", "aigua", "inundado", "inundada", "inundacion", "anegado", "charco", "agua", "riuada", "riada"],
  via: ["carretera", "calcada", "carrer tallat", "cua de camions", "retencio", "transit", "calzada", "trafico", "atasco", "retencion", "cola de camiones"],
  ferrocarril: ["tren", "trens", "via del tren", "ferrocarril", "ferroviari", "vago", "vagons", "trenes", "ferroviario", "vagon", "vagones"],
  edifici: ["coberta", "teulada", "nau", "magatzem", "sostre", "claraboia", "tejado", "cubierta", "nave", "almacen", "techo", "claraboya"],
  electric: ["cable", "cables", "llum", "fanal", "fanals", "enllumenat", "quadre electric", "apagada", "farola", "farolas", "luz", "apagon", "cuadro electrico"],
  mobiliari: ["tanca", "tanques", "senyal", "contenidor", "banc", "tendal", "cadires", "valla", "vallas", "senal", "contenedor", "banco", "toldo", "sillas", "papelera", "paperera"],
  moll: ["amarra", "amarres", "defensa", "defenses", "vaixell", "bolard", "noray", "amarre", "barco", "buque", "defensas", "bolardo"],
  fauna: ["ocell", "ocells", "gavina", "gavines", "animal", "animals", "peixos morts", "gaviota", "gaviotas", "pajaro", "pajaros", "peces muertos"],
  persones: ["aigua potable", "ombra", "cop de calor", "desmai", "mareig", "agua potable", "sombra", "golpe de calor", "desmayo", "mareo"],
  contaminacio: ["oli", "vessament", "taca", "residus", "combustible", "gasoil", "aceite", "vertido", "mancha", "residuos", "fuel"],
};
const PHENOMENON_WORDS: Words = {
  vent: ["vent", "ratxa", "ratxes", "mestral", "llevantada", "viento", "racha", "rachas", "vendaval"],
  pluja: ["pluja", "aiguat", "tempesta", "plou", "lluvia", "tormenta", "llueve", "diluvio"],
  onatge: ["onades", "onatge", "temporal de mar", "olas", "oleaje"],
  calamarsa: ["calamarsa", "pedra", "granizo", "pedrisco"],
  temperatura: ["calor", "calorada", "onada de calor", "ola de calor"],
  boira: ["boira", "niebla"],
};
const DANGER = ["ferit", "ferida", "ferits", "perill", "perillos", "atrapat", "atrapada", "ambulancia", "sang", "herido", "herida", "heridos", "peligro", "peligroso", "atrapado", "atrapada", "sangre", "socors", "socorro"];
const BLOCKS = ["tallat", "tallada", "no es pot passar", "no podem passar", "bloqueja", "tapa el pas", "talla el pas", "cortado", "cortada", "no se puede pasar", "no podemos pasar", "bloquea", "corta el paso", "obstruye"];

const count = (t: string, w: string) => t.split(` ${w} `).length - 1;
const NEG = new Set(["no", "sense", "cap", "ningu", "sin", "ningun", "ninguna", "nadie", "tampoc", "tampoco"]);
/** Hi és i no va negat just abans («no hi ha ferits», «sin heridos»). */
function said(t: string, words: string[]) {
  const toks = t.trim().split(" ");
  return words.some((w) => {
    const ws = w.split(" ");
    for (let i = 0; i + ws.length <= toks.length; i++) {
      if (ws.every((x, k) => toks[i + k] === x) && !toks.slice(Math.max(0, i - 3), i).some((x) => NEG.has(x))) return true;
    }
    return false;
  });
}
/** Les expressions de més paraules pesen més: «aigua potable» guanya a «aigua». */
function best<K extends string>(t: string, table: Record<K, string[]>): { id: K | null; hits: string[] } {
  let top: K | null = null, score = 0, hits: string[] = [];
  for (const [id, words] of Object.entries(table) as [K, string[]][]) {
    const found = words.filter((w) => count(t, w) > 0);
    const sc = found.reduce((a, w) => a + count(t, w) * w.split(" ").length, 0);
    if (sc > score) { top = id; score = sc; hits = found; }
  }
  return { id: top, hits };
}

/** «Talla tot el pas», «corta el carril de entrada»: el verb i el lloc de pas a poques paraules. */
const CUT = new Set(["talla", "tallen", "tallat", "tallada", "tapa", "tapen", "bloqueja", "corta", "cortan", "cortado", "cortada", "bloquea", "obstruye"]);
const WAY = new Set(["pas", "paso", "carrer", "calle", "carretera", "carril", "vial", "acces", "acceso", "entrada", "sortida", "salida", "passeig", "paseo", "via"]);
function near(t: string, a: Set<string>, b: Set<string>, within: number) {
  const toks = t.trim().split(" ");
  return toks.some((x, i) => a.has(x) && !toks.slice(Math.max(0, i - 3), i).some((y) => NEG.has(y)) && toks.slice(i + 1, i + 1 + within + 1).some((y) => b.has(y)));
}

export interface CallSuggestion {
  impact: ImpactId | null; zoneId: string | null; zoneCandidates: string[]; phenomenon: PhenomenonId | null;
  danger: boolean; blocks: boolean; description: string; confidence: number; matched: string[];
}

/** Primeres frases del que ha dit qui truca, per a la descripció. */
export function summary(text: string, max = 300) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return (end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}...`).trim();
}

export function extractFromSpeech(text: string, zones: { _id: string; name: string }[] = []): CallSuggestion {
  const t = plain(text);
  const impact = best(t, IMPACT_WORDS as Record<ImpactId, string[]>), ph = best(t, PHENOMENON_WORDS as Record<PhenomenonId, string[]>);
  const aliases: Record<string, string[]> = { ...ZONE_ALIASES };
  for (const z of zones) aliases[z._id] = [...new Set([...(aliases[z._id] ?? []), plain(z.name).trim()])];
  const zoneCandidates = Object.entries(aliases).filter(([, ws]) => ws.some((w) => t.includes(` ${w} `))).map(([id]) => id);
  // «Petxina» i «Ponts Petxina» són la mateixa zona; dues zones diferents són una ubicació vaga: ho decideix el SAC
  const zoneId = zoneCandidates.length === 1 ? zoneCandidates[0] : null;
  const danger = said(t, DANGER), blocks = said(t, BLOCKS) || near(t, CUT, WAY, 3);
  const matched = [...impact.hits, ...ph.hits];
  return {
    impact: impact.id, zoneId, zoneCandidates, phenomenon: ph.id, danger, blocks, description: summary(text), matched,
    // Per regles mai s'arriba al 90 %: el pare sempre ho passa al SAC perquè ho comprovi
    confidence: Math.round((0.4 + (impact.id ? 0.15 : 0) + (zoneId ? 0.15 : 0)) * 100) / 100,
  };
}
