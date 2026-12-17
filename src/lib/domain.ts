/**
 * Vocabulari comú de tota l'aplicació (client i servidor).
 * Un sol lloc on es defineix què és un fenomen, un impacte, un estat...
 * L'esquema segueix l'Excel de registre d'impactes de Puertos del Estado.
 */

export const APP_NAME = "Embat";
export const APP_TAGLINE = "Resiliència climàtica del Port de Tarragona";
export const PORT_AUTHORITY = "Autoritat Portuària de Tarragona";
export const PORT_CENTER: [number, number] = [41.1035, 1.2365]; // lat, lon

// ---------------------------------------------------------------- Fenòmens
export const PHENOMENA = {
  vent: {
    label: "Vent", long: "Temporal de vent", pde: "Viento",
    params: [
      { k: "intensitat", label: "Intensitat", unit: "km/h", pde: "Intensidad" },
      { k: "ratxa", label: "Ratxa màxima", unit: "km/h", pde: "Intensidad (racha máxima)" },
      { k: "direccio", label: "Direcció", unit: "", pde: "Dirección" },
    ],
  },
  onatge: {
    label: "Onatge", long: "Temporal de mar", pde: "Oleaje",
    params: [
      { k: "alcada", label: "Alçada d'ona", unit: "m", pde: "Altura de ola" },
      { k: "periode", label: "Període d'ona", unit: "s", pde: "Periodo de ola" },
      { k: "direccio", label: "Direcció de l'onatge", unit: "", pde: "Dirección del oleaje" },
    ],
  },
  pluja: {
    label: "Pluja", long: "Temporal de pluja", pde: "Precipitación",
    params: [
      { k: "acumulada", label: "Precipitació acumulada", unit: "mm", pde: "Precipitación acumulada" },
      { k: "intensitat", label: "Intensitat màxima", unit: "mm/h", pde: "Intensidad máxima" },
    ],
  },
  calamarsa: {
    label: "Calamarsa", long: "Calamarsada", pde: "Precipitación",
    params: [{ k: "diametre", label: "Diàmetre de la pedra", unit: "mm", pde: "Diámetro del granizo" }],
  },
  temperatura: {
    label: "Calor extrema", long: "Onada de calor", pde: "Temperatura del aire",
    params: [
      { k: "maxima", label: "Temperatura màxima", unit: "°C", pde: "Temperatura máxima" },
      { k: "minima", label: "Temperatura mínima", unit: "°C", pde: "Temperatura mínima" },
    ],
  },
  nivell_mar: {
    label: "Nivell del mar", long: "Pujada del nivell del mar", pde: "Nivel del Mar",
    params: [
      { k: "plenamar", label: "Plenamar", unit: "m", pde: "Pleamar" },
      { k: "baixamar", label: "Baixamar", unit: "m", pde: "Bajamar" },
      { k: "marea", label: "Marea meteorològica", unit: "m", pde: "Marea meteorológica" },
      { k: "mitja", label: "Nivell mitjà", unit: "m", pde: "Nivel medio" },
    ],
  },
  corrents: {
    label: "Corrents marins", long: "Corrents marins intensos", pde: "Corrientes marinas",
    params: [
      { k: "intensitat", label: "Intensitat", unit: "nusos", pde: "Intensidad" },
      { k: "direccio", label: "Direcció", unit: "", pde: "Dirección" },
    ],
  },
  boira: {
    label: "Boira", long: "Boira densa", pde: "Niebla",
    params: [{ k: "visibilitat", label: "Visibilitat", unit: "m", pde: "Visibilidad" }],
  },
} as const;
export type PhenomenonId = keyof typeof PHENOMENA;
export const PHENOMENON_IDS = Object.keys(PHENOMENA) as [PhenomenonId, ...PhenomenonId[]];

// ---------------------------------------------------------------- Impactes
// org: qui se n'encarrega per defecte. base: severitat de partida (1-5).
export const IMPACTS = {
  inundacio: { label: "Inundació", org: "manteniment", base: 3, steps: ["Senyalitzar i tallar el pas si cal", "Revisar embornals i bombes", "Bombar l'aigua acumulada", "Netejar i reobrir el pas"] },
  arbre: { label: "Arbre o branca caiguda", org: "jardineria", base: 3, steps: ["Abalisar la zona", "Tallar i retirar l'arbre", "Revisar els arbres propers", "Netejar i reobrir el pas"] },
  via: { label: "Via o accés tallat", org: "policia", base: 3, steps: ["Senyalitzar el tall", "Marcar un itinerari alternatiu", "Retirar l'obstacle", "Reobrir i comprovar la circulació"] },
  ferrocarril: { label: "Ferrocarril", org: "ferroviari", base: 4, steps: ["Aturar la circulació de trens al tram", "Inspeccionar via i senyalització", "Reparar o substituir", "Provar i restablir el servei"] },
  edifici: { label: "Edifici o magatzem", org: "manteniment", base: 3, steps: ["Assegurar la zona", "Inspeccionar coberta i estructura", "Protegir la mercaderia", "Reparar"] },
  electric: { label: "Electricitat o enllumenat", org: "electricitat", base: 3, steps: ["Tallar la tensió del tram", "Localitzar l'avaria", "Reparar", "Restablir el subministrament"] },
  mobiliari: { label: "Senyal, tanca o mobiliari", org: "manteniment", base: 2, steps: ["Retirar elements solts", "Reparar o reposar", "Comprovar la fixació"] },
  moll: { label: "Moll o amarratge", org: "operacions", base: 4, steps: ["Avisar pràctics i amarradors", "Reforçar amarres", "Inspeccionar defenses i bolards", "Autoritzar la represa d'operacions"] },
  fauna: { label: "Animals ferits o morts", org: "mediambient", base: 2, steps: ["Delimitar la zona", "Recollir amb protecció", "Avisar Agents Rurals si cal"] },
  persones: { label: "Falta d'ombra o d'aigua", org: "portciutat", base: 3, steps: ["Habilitar un punt d'aigua", "Habilitar una zona d'ombra", "Informar treballadors i visitants"] },
  contaminacio: { label: "Abocament o residus", org: "mediambient", base: 4, steps: ["Contenir l'abocament", "Identificar l'origen", "Recollir i gestionar el residu", "Comprovar la qualitat de l'aigua"] },
  altres: { label: "Una altra cosa", org: "manteniment", base: 2, steps: ["Inspeccionar", "Resoldre", "Comprovar"] },
} as const;
export type ImpactId = keyof typeof IMPACTS;
export const IMPACT_IDS = Object.keys(IMPACTS) as [ImpactId, ...ImpactId[]];

export const ECON_TYPES = {
  cap: { label: "Sense impacte econòmic", pde: "Sin impacto económico" },
  danys: { label: "Danys materials", pde: "Daños materiales" },
  interrupcio: { label: "Interrupció de l'activitat", pde: "Interrupción de la actividad" },
  sobrecost: { label: "Sobrecost operatiu", pde: "Sobrecoste operativo" },
  mixt: { label: "Danys i interrupció", pde: "Daños materiales e interrupción" },
} as const;
export type EconId = keyof typeof ECON_TYPES;

// ---------------------------------------------------------------- Severitat, prioritat i estat
export const SEVERITIES = {
  1: { label: "Molt baixa", pde: "Muy baja" },
  2: { label: "Baixa", pde: "Baja" },
  3: { label: "Mitjana", pde: "Media" },
  4: { label: "Alta", pde: "Alta" },
  5: { label: "Molt alta", pde: "Muy Alta" },
} as const;
export type Severity = keyof typeof SEVERITIES;

export const PRIORITIES = {
  P1: { label: "Immediata" },
  P2: { label: "Urgent" },
  P3: { label: "Normal" },
  P4: { label: "Pot esperar" },
} as const;
export type PriorityId = keyof typeof PRIORITIES;

export const STATUSES = {
  nova: { label: "Nova", help: "Encara no l'ha revisada ningú" },
  validada: { label: "Assignada", help: "Té responsable, falta començar" },
  en_curs: { label: "En curs", help: "Hi ha un equip treballant-hi" },
  resolta: { label: "Resolta", help: "Feta, falta comprovar-la i tancar" },
  tancada: { label: "Tancada", help: "Comprovada i arxivada" },
  descartada: { label: "Descartada", help: "Duplicada o no procedeix" },
} as const;
export type StatusId = keyof typeof STATUSES;
export const OPEN_STATUSES: StatusId[] = ["nova", "validada", "en_curs"];

export const ORDER_STATUSES = {
  pendent: { label: "Pendent" },
  en_curs: { label: "En curs" },
  feta: { label: "Feta" },
  cancellada: { label: "Cancel·lada" },
} as const;
export type OrderStatusId = keyof typeof ORDER_STATUSES;

// ---------------------------------------------------------------- Zones i episodis
export const OP_STATUSES = {
  operatiu: { label: "Operativa" },
  limitat: { label: "Limitada" },
  aturat: { label: "Aturada" },
} as const;
export type OpStatusId = keyof typeof OP_STATUSES;

export const AREAS = { port: "Recinte portuari", ciutat: "Port-Ciutat" } as const;
export type AreaId = keyof typeof AREAS;

export const LEVELS = {
  groc: { label: "Groc", help: "Atenció" },
  taronja: { label: "Taronja", help: "Perill important" },
  vermell: { label: "Vermell", help: "Perill extrem" },
} as const;
export type LevelId = keyof typeof LEVELS;

export const PHASES = {
  vigilancia: { label: "Vigilància", help: "Preparar-se abans que arribi" },
  emergencia: { label: "Emergència", help: "Protegir persones i respondre" },
  recuperacio: { label: "Recuperació", help: "Tornar a la normalitat" },
  tancat: { label: "Tancat", help: "Avaluar i aprendre" },
} as const;
export type PhaseId = keyof typeof PHASES;
export const PHASE_ORDER: PhaseId[] = ["vigilancia", "emergencia", "recuperacio", "tancat"];

// ---------------------------------------------------------------- Persones i canals
export const REPORTERS = {
  ciutadania: "Ciutadania",
  treballador: "Treballador/a del recinte",
  apt: "Personal de l'Autoritat Portuària",
  agent_ia: "Agent d'IA",
} as const;
export type ReporterId = keyof typeof REPORTERS;

export const CHANNELS = {
  web: "Formulari web",
  qr: "Codi QR",
  telefon: "Telèfon",
  correu: "Correu",
  intern: "Tauler",
  agent_ia: "Agent d'IA",
} as const;
export type ChannelId = keyof typeof CHANNELS;

export const ROLES = {
  admin: { label: "Administració", help: "Accés complet i configuració" },
  coordinacio: { label: "Coordinació", help: "Valida, assigna i gestiona episodis" },
  operatiu: { label: "Equip operatiu", help: "Actualitza incidències i ordres de treball" },
  extern: { label: "Entitat externa", help: "Només veu el que li pertoca, sense dades personals" },
  direccio: { label: "Direcció", help: "Consulta i informes" },
} as const;
export type RoleId = keyof typeof ROLES;

export type Permission = "gestiona" | "actualitza" | "episodis" | "configura" | "dadesPersonals" | "comunica";
const GRANTS: Record<RoleId, Permission[]> = {
  admin: ["gestiona", "actualitza", "episodis", "configura", "dadesPersonals", "comunica"],
  coordinacio: ["gestiona", "actualitza", "episodis", "dadesPersonals", "comunica"],
  operatiu: ["actualitza", "comunica"],
  extern: ["actualitza"],
  direccio: [],
};
export const can = (role: RoleId, p: Permission) => GRANTS[role].includes(p);

// ---------------------------------------------------------------- Prioritat calculada
export interface PriorityInput { severity: number; criticality: number; danger: boolean; blocks: boolean }

/** Puntuació 0-100: severitat (50), zona (20), perill per a persones (20), activitat tallada (10). */
export function priorityScore({ severity, criticality, danger, blocks }: PriorityInput) {
  return Math.round(severity * 10 + (criticality / 3) * 20 + (danger ? 20 : 0) + (blocks ? 10 : 0));
}
export function priorityOf(input: PriorityInput): PriorityId {
  const s = priorityScore(input);
  if (s >= 80 || (input.danger && input.severity >= 4)) return "P1";
  if (s >= 60) return "P2";
  if (s >= 40) return "P3";
  return "P4";
}

/** Severitat inicial quan qui avisa no n'és expert: tipus d'impacte + dues preguntes de sí o no. */
export function initialSeverity(impact: ImpactId, danger: boolean, blocks: boolean): Severity {
  return Math.min(5, IMPACTS[impact].base + (danger ? 1 : 0) + (blocks ? 1 : 0)) as Severity;
}

// ---------------------------------------------------------------- Configuració per defecte
export interface Settings {
  _id: "global";
  sla: Record<PriorityId, { ack: number; resolve: number }>; // minuts
  thresholds: Record<"vent" | "onatge" | "pluja" | "temperatura", [number, number, number]>;
  limitedFactor: number; // quina part del cost/h compta quan una zona està limitada
  retentionDays: number; // dies fins a esborrar dades de contacte un cop tancada
  /** El pare decideix sol els casos clars. Si és fals, només proposa i sempre decideix el SAC. */
  aiAutoAccept: boolean;
  aiMinConfidence: number;
  /** Nivell a partir del qual una alerta dels sensors avisa directament el SAC. */
  alertDirectLevel: LevelId;
  weatherMode: "real" | "simulada";
}
export const DEFAULT_SETTINGS: Settings = {
  _id: "global",
  sla: {
    P1: { ack: 15, resolve: 4 * 60 },
    P2: { ack: 60, resolve: 12 * 60 },
    P3: { ack: 4 * 60, resolve: 48 * 60 },
    P4: { ack: 24 * 60, resolve: 7 * 24 * 60 },
  },
  thresholds: { vent: [70, 90, 110], onatge: [2, 3.5, 5], pluja: [20, 40, 60], temperatura: [34, 37, 40] },
  limitedFactor: 0.4,
  retentionDays: 30,
  aiAutoAccept: true,
  aiMinConfidence: 0.9,
  alertDirectLevel: "taronja",
  weatherMode: "real",
};
export const THRESHOLD_INFO = {
  vent: { label: "Ratxa de vent", unit: "km/h" },
  onatge: { label: "Alçada d'ona", unit: "m" },
  pluja: { label: "Pluja en 1 hora", unit: "mm" },
  temperatura: { label: "Temperatura", unit: "°C" },
} as const;
export type ThresholdId = keyof typeof THRESHOLD_INFO;

export function levelFor(value: number, t: [number, number, number]): LevelId | null {
  return value >= t[2] ? "vermell" : value >= t[1] ? "taronja" : value >= t[0] ? "groc" : null;
}

// ---------------------------------------------------------------- Protocols d'episodi
type Task = { phase: PhaseId; text: string; org: string };
const COMMON: Task[] = [
  { phase: "vigilancia", text: "Revisar la previsió i confirmar el nivell d'avís", org: "sac" },
  { phase: "vigilancia", text: "Avisar terminals, concessionaris i serveis", org: "sac" },
  { phase: "vigilancia", text: "Confirmar equips de guàrdia i material", org: "manteniment" },
  { phase: "emergencia", text: "Validar els avisos nous en menys de 15 minuts", org: "sac" },
  { phase: "emergencia", text: "Actualitzar l'estat de cada zona afectada", org: "operacions" },
  { phase: "recuperacio", text: "Inspeccionar totes les zones afectades", org: "manteniment" },
  { phase: "recuperacio", text: "Autoritzar la reobertura de les zones aturades", org: "operacions" },
  { phase: "recuperacio", text: "Comunicar el retorn a la normalitat", org: "sac" },
  { phase: "tancat", text: "Completar costos i fotografies", org: "manteniment" },
  { phase: "tancat", text: "Exportar el registre per a Puertos del Estado", org: "sac" },
  { phase: "tancat", text: "Anotar què cal millorar", org: "sac" },
];
const SPECIFIC: Partial<Record<PhenomenonId, Task[]>> = {
  vent: [
    { phase: "vigilancia", text: "Assegurar grues, contenidors i elements solts", org: "operacions" },
    { phase: "vigilancia", text: "Tancar el pas sota l'arbrat del Moll de Costa", org: "portciutat" },
    { phase: "emergencia", text: "Aturar les grues que superin el límit de vent", org: "operacions" },
    { phase: "emergencia", text: "Comprovar la senyalització ferroviària", org: "ferroviari" },
    { phase: "recuperacio", text: "Revisar l'arbrat abans d'obrir els passeigs", org: "jardineria" },
  ],
  onatge: [
    { phase: "vigilancia", text: "Tancar l'accés al Dic de Llevant", org: "policia" },
    { phase: "vigilancia", text: "Reforçar amarres i avisar pràctics", org: "operacions" },
    { phase: "emergencia", text: "Valorar el tancament del port a la navegació", org: "operacions" },
    { phase: "recuperacio", text: "Inspeccionar el dic, les defenses i els bolards", org: "manteniment" },
  ],
  pluja: [
    { phase: "vigilancia", text: "Netejar embornals als Ponts Petxina i al Pg. Independència", org: "manteniment" },
    { phase: "vigilancia", text: "Comprovar les bombes d'aigua", org: "manteniment" },
    { phase: "emergencia", text: "Tallar el pas als trams inundats i desviar el trànsit", org: "policia" },
    { phase: "emergencia", text: "Coordinar els desviaments amb l'Ajuntament", org: "ajuntament" },
    { phase: "recuperacio", text: "Netejar fang i revisar el paviment", org: "manteniment" },
  ],
  calamarsa: [
    { phase: "vigilancia", text: "Protegir vehicles i mercaderia a l'aire lliure", org: "terminals" },
    { phase: "emergencia", text: "Aturar la feina a l'exterior", org: "operacions" },
    { phase: "recuperacio", text: "Inspeccionar cobertes i claraboies dels magatzems", org: "manteniment" },
    { phase: "recuperacio", text: "Recollir les aus mortes", org: "mediambient" },
  ],
  temperatura: [
    { phase: "vigilancia", text: "Habilitar punts d'aigua potable", org: "portciutat" },
    { phase: "vigilancia", text: "Instal·lar ombres a les zones d'espera", org: "portciutat" },
    { phase: "emergencia", text: "Adaptar els horaris de feina a l'exterior", org: "operacions" },
    { phase: "emergencia", text: "Reforçar la vigilància sanitària als creuers", org: "portciutat" },
  ],
  boira: [
    { phase: "emergencia", text: "Restringir les maniobres segons la visibilitat", org: "operacions" },
    { phase: "emergencia", text: "Reduir la velocitat als vials del port", org: "policia" },
  ],
};
export function protocolFor(ph: PhenomenonId) {
  return [...(SPECIFIC[ph] ?? []), ...COMMON]
    .sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase))
    .map((t, i) => ({ id: `t${i + 1}`, phase: t.phase, text: t.text, orgId: t.org, done: false, doneBy: null as string | null, doneAt: null as string | null }));
}
