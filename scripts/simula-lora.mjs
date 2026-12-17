/**
 * Simulador de la mare (xarxa LoRa). Envia lectures en el format de The Things Stack, com ho faria la integració HTTP
 * del servidor de xarxa, als sensors donats d'alta. Serveix per veure les alertes predictives sense sensors reals.
 *
 *   node scripts/simula-lora.mjs http://localhost:3000 embat_LA_TEVA_CLAU [ratxa_km_h] [ona_m] [pluja_mm_h]
 *
 * Per defecte: ratxa de 95 km/h (nivell taronja amb els llindars de partida), ona de 3,8 m i pluja de 25 mm/h.
 */
const [base = "http://localhost:3000", clau = process.env.EMBAT_CLAU, ratxa = "95", ona = "3.8", pluja = "25"] = process.argv.slice(2);
if (!clau) { console.error("Falta la clau. Crea-la a Configuració > Agents d'IA i passa-la com a segon argument."); process.exit(1); }

async function crida(ruta, body) {
  const r = await fetch(`${base.replace(/\/$/, "")}/api/v1${ruta}`, {
    method: body ? "POST" : "GET", headers: { authorization: `Bearer ${clau}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body),
  });
  const dades = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 422) throw new Error(`${ruta}: ${r.status} ${dades.error ?? ""}`);
  return { status: r.status, dades };
}

const { dades: sensors } = await crida("/sensors");
const actius = sensors.filter((s) => s.active);
if (!actius.length) { console.log("No hi ha cap sensor actiu. Dona'n d'alta a Configuració > Sensors LoRa."); process.exit(0); }

const g = Number(ratxa), ara = new Date();
const mesura = { gust: g, wind: Math.round(g * 0.63), windDir: 95, wave: Number(ona), wavePeriod: 8.5, rain1h: Number(pluja), rainAcc: Number(pluja) * 2, temp: 15, seaLevel: 0.4 };
// Missatges com els de The Things Stack v3 (uplink_message.decoded_payload). Els noms poden ser els d'Embat o àlies habituals.
const missatges = actius.map((s, k) => ({
  end_device_ids: { device_id: s._id, ...(s.devEui ? { dev_eui: s.devEui } : {}), application_ids: { application_id: "embat-port" } },
  received_at: new Date(+ara - k * 1000).toISOString(),
  uplink_message: {
    f_port: 1, f_cnt: Math.floor(+ara / 600_000) % 65536,
    decoded_payload: Object.fromEntries(s.metrics.map((m) => [m, mesura[m]]).filter(([, v]) => v != null)),
    rx_metadata: [{ gateway_ids: { gateway_id: "gw-simulador" }, rssi: -90 - k, snr: 7 }],
  },
}));

const { status, dades } = await crida("/lectures", missatges);
console.log(`Resposta ${status}: ${dades.accepted ?? 0} lectures desades, ${dades.duplicates ?? 0} repetides.`);
if (dades.alerts?.length) console.log(`Alertes noves o actualitzades: ${dades.alerts.join(", ")}`);
for (const e of [...(dades.errors ?? []), ...(dades.ignored ?? [])]) console.log(`- ${e}`);

const { dades: alertes } = await crida("/alertes?estat=activa");
console.log(`\nAlertes actives: ${alertes.length}`);
for (const a of alertes.slice(0, 10)) console.log(`- ${a._id} ${a.level} ${a.phenomenon} a ${a.zoneId}: pic ${a.peak.value} ${a.peak.unit}`);
console.log(`\nJa les pots veure a ${base}/alertes`);
