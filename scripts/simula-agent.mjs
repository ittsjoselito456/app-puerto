/**
 * Client de prova de l'API d'agents. No fa servir cap IA: imita el recorregut que farà un agent real.
 *
 *   node scripts/simula-agent.mjs http://localhost:3000 embat_LA_TEVA_CLAU
 *
 * 1. Llegeix el catàleg.   2. Envia tres informes (complet, incomplet i repetit) i mostra què n'ha decidit el pare.
 * 3. Envia un informe no vàlid tres vegades: la barrera el torna dues vegades i la tercera el passa al SAC.
 * 4. Processa els documents de text que hi hagi a la cua.   5. Mostra en quin estat ha quedat tot.
 */
const [base = "http://localhost:3000", clau = process.env.EMBAT_CLAU] = process.argv.slice(2);
if (!clau) { console.error("Falta la clau. Crea-la a Configuració > Agents d'IA i passa-la com a segon argument."); process.exit(1); }

async function crida(ruta, { method = "GET", body, form } = {}) {
  const r = await fetch(`${base.replace(/\/$/, "")}/api/v1${ruta}`, {
    method, headers: { authorization: `Bearer ${clau}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : form,
  });
  if (ruta.endsWith("/fitxer") && r.ok) return Buffer.from(await r.arrayBuffer());
  const dades = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${method} ${ruta}: ${r.status} ${dades.error ?? ""}`), { status: r.status, dades });
  return dades;
}

const cat = await crida("/cataleg");
console.log(`Catàleg: ${cat.zones.length} zones, ${cat.impactes.length} impactes, ${cat.fenomens.length} fenòmens\n`);

const ara = Date.now(), tanda = ara.toString(36);
const complet = {
  externalId: `simulacio-${tanda}-1`, agent: "Simulador", confidence: 0.93, channel: "correu", sources: [`correu:simulacio-${tanda}@exemple.cat`],
  receivedAt: new Date(ara - 20 * 60_000).toISOString(),
  rawText: "Hola, a la nau gran del Moll de Catalunya el vent ha arrencat part de la coberta i hi ha xapes pel mig del vial.",
  title: "Coberta arrencada al Moll de Catalunya", description: "El vent ha arrencat part de la coberta de la nau gran. Hi ha xapes al vial.",
  impact: "edifici", phenomenon: "vent", severity: 4, danger: true, blocks: true, zoneId: "moll-catalunya", place: "Nau gran, costat mar",
  occurredAt: new Date(ara - 25 * 60_000).toISOString(), econ: { type: "danys", cost: null }, params: { ratxa: "92" },
};
const proves = [
  ["complet", complet],
  ["incomplet (falten dades)", { externalId: `simulacio-${tanda}-2`, agent: "Simulador", channel: "telefon", confidence: 0.45, rawText: "hi ha aigua x tot arreu, no es pot passar", description: "Aigua acumulada que impedeix el pas. No diu on és." }],
  ["repetit (mateix externalId)", complet],
];
for (const [nom, informe] of proves) {
  const r = await crida("/informes", { method: "POST", body: informe });
  console.log(`Informe ${nom}: ${r.status}${r.repeated ? ", ja el teníem" : ""}${r.decision ? `, el pare proposa «${r.decision}»` : ""}${r.missing.length ? `, falta ${r.missing.join(", ")}` : ""}${r.reasons?.length ? ` (${r.reasons.join("; ")})` : ""}`);
}

// Barrera de protecció: un informe no vàlid torna al fill com a màxim dues vegades; la tercera, el revisa el SAC
const dolent = { externalId: `simulacio-${tanda}-barrera`, agent: "Simulador", confidence: 0.6, rawText: "Han caigut unes tanques a la zona del far", description: "Tanques caigudes", impact: "tanques", zoneId: "el-far" };
for (let intent = 1; intent <= 3; intent++) {
  try {
    const r = await crida("/informes", { method: "POST", body: dolent });
    console.log(`Intent ${intent}: ${r.sac ? "passa al SAC amb el que és vàlid" : r.status}`);
  } catch (e) {
    if (e.status !== 422) throw e;
    console.log(`Intent ${intent}: la barrera el torna (${e.dades.issues.map((x) => x.path).join(", ")}), queden ${e.dades.retriesLeft} intents`);
  }
}

const cua = await crida("/documents");
console.log(`\nDocuments pendents: ${cua.length}`);
for (const doc of cua) {
  if (!doc.type.startsWith("text/")) { console.log(`- ${doc.name}: ${doc.type}, el simulador només llegeix text. Es queda a la cua.`); continue; }
  try { await crida(`/documents/${doc._id}`, { method: "PATCH", body: { status: "en_proces" } }); } catch (e) {
    if (e.status === 409) { console.log(`- ${doc.name}: ja el té un altre agent`); continue; }
    throw e;
  }
  try {
    const text = (await crida(`/documents/${doc._id}/fitxer`)).toString("utf8");
    // Aquí és on un agent de debò faria servir el model d'IA. El simulador només busca noms de zones.
    const zona = cat.zones.find((z) => text.toLowerCase().includes(z.name.toLowerCase()));
    await crida("/informes", { method: "POST", body: {
      externalId: `doc-${doc._id}`, documentId: doc._id, agent: "Simulador", confidence: 0.3, rawText: text.slice(0, 20_000),
      description: text.trim().slice(0, 300).padEnd(3, "."), zoneId: zona?._id ?? null,
    } });
    await crida(`/documents/${doc._id}`, { method: "PATCH", body: { status: "processat" } });
    console.log(`- ${doc.name}: llegit${zona ? ` (${zona.name})` : ""}`);
  } catch (e) {
    await crida(`/documents/${doc._id}`, { method: "PATCH", body: { status: "error", error: e.message.slice(0, 200) } });
    console.log(`- ${doc.name}: ${e.message}`);
  }
}

console.log("\nEstat dels últims informes d'aquesta clau:");
for (const i of (await crida("/informes")).slice(0, 8)) console.log(`- ${i.externalId ?? i._id}: ${i.status}${i.incidentId ? ` -> ${i.incidentId}` : ""}`);
console.log(`\nJa els pots revisar a ${base}/safata`);
