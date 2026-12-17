import type { Org, Zone } from "./types";

/** Agents implicats. Els correus són d'exemple: s'editen a Configuració. */
export const ORGS: Org[] = [
  { _id: "sac", name: "Servei d'Atenció al Client", short: "SAC", internal: true, email: "", phone: "" },
  { _id: "manteniment", name: "Manteniment i Conservació", short: "Manteniment", internal: true, email: "", phone: "" },
  { _id: "policia", name: "Policia Portuària", short: "Policia Portuària", internal: true, email: "", phone: "" },
  { _id: "operacions", name: "Operacions i Serveis Portuaris", short: "Operacions", internal: true, email: "", phone: "" },
  { _id: "mediambient", name: "Medi Ambient", short: "Medi Ambient", internal: true, email: "", phone: "" },
  { _id: "portciutat", name: "Port-Ciutat", short: "Port-Ciutat", internal: true, email: "", phone: "" },
  { _id: "ajuntament", name: "Ajuntament de Tarragona", short: "Ajuntament", internal: false, email: "", phone: "" },
  { _id: "ferroviari", name: "Gestor ferroviari", short: "Ferroviari", internal: false, email: "", phone: "" },
  { _id: "jardineria", name: "Contracta de jardineria", short: "Jardineria", internal: false, email: "", phone: "" },
  { _id: "electricitat", name: "Contracta d'electricitat", short: "Electricitat", internal: false, email: "", phone: "" },
  { _id: "terminals", name: "Terminals i concessionaris", short: "Terminals", internal: false, email: "", phone: "" },
  { _id: "emergencies", name: "Protecció Civil i Bombers", short: "Emergències", internal: false, email: "", phone: "112" },
];

type Row = [id: string, name: string, area: "port" | "ciutat", lat: number, lon: number, criticality: 1 | 2 | 3, costHour: number, orgId: string, approx?: boolean];
/** Coordenades d'OpenStreetMap. El cost per hora és un valor de partida que cada port ha d'ajustar. */
const ROWS: Row[] = [
  ["moll-costa", "Moll de Costa", "ciutat", 41.10937, 1.2462, 2, 350, "portciutat"],
  ["serrallo", "Serrallo i Moll de Pescadors", "ciutat", 41.10915, 1.24095, 2, 420, "portciutat"],
  ["port-esportiu", "Port Esportiu", "ciutat", 41.1084, 1.25155, 1, 280, "portciutat"],
  ["passeig-independencia", "Passeig de la Independència", "ciutat", 41.11689, 1.23735, 2, 300, "ajuntament"],
  ["ponts-petxina", "Ponts Petxina", "ciutat", 41.1112, 1.23885, 3, 650, "ajuntament", true],
  ["acces-eix", "Accés Eix Transversal", "port", 41.11375, 1.22707, 3, 1800, "policia"],
  ["acces-llevant", "Accés Llevant", "port", 41.10819, 1.25021, 2, 500, "policia"],
  ["dic-llevant", "Dic de Llevant", "port", 41.1008, 1.2446, 2, 400, "operacions"],
  ["moll-lleida", "Moll de Lleida", "port", 41.1057, 1.24558, 2, 900, "operacions"],
  ["moll-arago", "Moll d'Aragó", "port", 41.10229, 1.24133, 3, 1500, "operacions"],
  ["moll-reus", "Moll de Reus", "port", 41.10655, 1.24026, 2, 800, "operacions"],
  ["moll-rioja", "Moll de la Rioja", "port", 41.105, 1.23661, 2, 800, "operacions"],
  ["moll-castella", "Moll de Castella", "port", 41.10282, 1.23152, 3, 1600, "operacions"],
  ["moll-navarra", "Moll de Navarra", "port", 41.09756, 1.23207, 2, 900, "operacions"],
  ["moll-catalunya", "Moll de Catalunya", "port", 41.09325, 1.22719, 3, 1900, "operacions"],
  ["moll-quimica", "Moll de la Química", "port", 41.0987, 1.2234, 3, 2400, "operacions"],
  ["moll-galicia", "Moll de Galícia", "port", 41.09656, 1.20584, 1, 500, "operacions"],
  ["moll-cantabria", "Moll de Cantàbria", "port", 41.0918, 1.20814, 2, 1100, "operacions"],
  ["moll-andalusia", "Moll d'Andalusia", "port", 41.09415, 1.21189, 3, 2000, "operacions"],
];
export const ZONES = ROWS.map(([_id, name, area, lat, lon, criticality, costHour, orgId, approx]): Omit<Zone, "statusSince"> => ({
  _id, name, area, lat, lon, criticality, costHour, orgId, status: "operatiu", statusReason: "", ...(approx ? { approx: true } : {}),
}));