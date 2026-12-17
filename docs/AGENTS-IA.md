# Com connectar els agents d'IA i els sensors a Embat

Guia per a l'equip que dissenya el mòdul d'IA. Segueix l'esquema final del repte ([esquema-modul-ia.png](esquema-modul-ia.png)):

![Esquema del mòdul d'IA](esquema-modul-ia.png)

- **Fills** (agents d'IA): un per canal (web, trucada, correu). Llegeixen l'avís i n'extreuen els camps de l'esquema comú.
- **Barrera de protecció** (codi): valida cada informe. Si no és vàlid, el torna al fill com a màxim dues vegades; si continua fallant, el passa al SAC.
- **Pare**: proposa i decideix. Completa el clima, fusiona els avisos repetits i els agrupa en episodis. El SAC només hi intervé en els casos dubtosos.
- **Mare** (xarxa LoRa): mesures climàtiques locals i traçables. Sense IA: compara amb llindars i genera alertes predictives.

Cap agent escriu directament a la base de dades: tot passa per aquesta API.

## Començar en tres passos

1. A Embat, entra com a Administració i ves a **Configuració > Agents d'IA**. Crea una clau per a cada fill i una per al servidor de xarxa LoRa. Només es mostra una vegada.
2. Comprova que funciona:

   ```bash
   curl http://localhost:3000/api/v1/cataleg -H "Authorization: Bearer embat_LA_TEVA_CLAU"
   ```

3. Envia el primer informe:

   ```bash
   curl http://localhost:3000/api/v1/informes \
     -H "Authorization: Bearer embat_LA_TEVA_CLAU" \
     -H "Content-Type: application/json" \
     -d '{"description":"Arbre caigut davant del Tinglado 3, talla el pas","impact":"arbre","zoneId":"moll-costa","severity":4,"blocks":true,"confidence":0.9,"externalId":"correu-1842","channel":"correu","sources":["correu:<CAB1842@exemple.cat>"]}'
   ```

L'adreça depèn d'on corri l'agent:

| On és l'agent | Adreça |
|---|---|
| Al mateix ordinador | `http://localhost:3000` |
| En un altre ordinador de la xarxa | `http://IP-DE-L-ORDINADOR:3000` |
| En un contenidor del mateix `docker-compose.yml` | `http://app:3000` |

L'especificació OpenAPI completa és a `/api/v1/openapi.json`. Surt del mateix esquema que valida les peticions, o sigui que sempre està al dia.

**Si els fills són en Python**, feu servir [`agents/python/embat_fill.py`](../agents/python/embat_fill.py): hi ha l'esquema comú en **Pydantic** (el mirall exacte del que valida el servidor), la neteja de correus, la ubicació a zona de la llista tancada i el bucle de reintents de la barrera. Proves: `cd agents/python && python -m unittest -v`.

## Els fills: què fa cadascun

| Fill | Entrada | Què ha de fer (segons l'esquema) | `channel` |
|---|---|---|---|
| Web | Formulari propi amb els camps de l'Excel | IA només per al text lliure i les fotos | `web` |
| Trucada | Veu | Veu a text (transcripció), soroll i ubicacions vagues, ubicació a zona de la llista tancada, extreure els camps | `telefon` |
| Correu | Correus i adjunts | Netejar fils i reenviaments, adjunts i fotos com a evidència, ubicació a zona de la llista tancada, extreure els camps | `correu` |

El formulari públic d'Embat (`/avisa`) ja és el fill web: entra pel mateix pare que els altres.

**El fill de trucades ja està fet** amb Twilio Real-Time Transcription (vegeu «Trucades en directe» al README):

- **Veu a text:** el fa Twilio en directe, només de la veu de qui truca. Els noms de les zones s'envien com a pistes al reconeixement.
- **Soroll i ubicacions vagues:** si qui truca diu dues zones o cap, la zona es deixa buida i el SAC li pot preguntar mentre parla.
- **Ubicació a zona de la llista tancada i extracció de camps:**
  - mentre parla, per regles ([src/lib/fill-trucada.ts](../src/lib/fill-trucada.ts)), per omplir el formulari del SAC;
  - en penjar, amb IA si hi ha `ANTHROPIC_API_KEY` ([src/lib/fill-ia.ts](../src/lib/fill-ia.ts)), amb un model que omple l'esquema comú. El que torna passa per la barrera i, si no és vàlid, se li torna amb els errors com a màxim dues vegades.
- L'informe surt amb `channel: "telefon"`, la transcripció a `rawText`, l'hora de la trucada a `receivedAt` i `trucada:<CallSid>` a `sources`.

## Enviar un informe

`POST /api/v1/informes`

Esquema comú = **Excel de Puertos del Estado** (blocs 1, 2, 4 i 6) + **camps de control**. Només `description` és obligatori. **Si l'agent no sap una dada, que no l'enviï**: una dada inventada és pitjor que una que falta.

| Camp | Tipus | Què és |
|---|---|---|
| `description` | text, 3 a 2.000 | Què ha passat, en una o dues frases. **Obligatori** |
| `externalId` | text, fins a 120 | Identificador propi. Si es repeteix, no es duplica. **Repetiu-lo en els reintents**: és com la barrera compta els intents |
| `channel` | `telefon`, `correu` o `web` | Canal per on va arribar l'avís original. Control |
| `receivedAt` | data ISO 8601 | Hora de recepció de la trucada o del correu. Els terminis compten des d'aquí. Control |
| `confidence` | 0 a 1 | Seguretat de l'agent en les dades. Per defecte, 0.5. Control |
| `rawText` | text, fins a 20.000 | Transcripció o correu net. Surt al costat de l'informe perquè la persona ho contrasti. Control |
| `sources` | llista de textos | Fonts: id del correu, noms d'adjunts, id de la trucada. Surten a l'Excel (bloc 6, evidència). Control |
| `title` | text, fins a 120 | Títol curt. Si falta, Embat en posa un |
| `impact` | identificador | Tipus d'impacte (vegeu el catàleg) |
| `phenomenon` | identificador | Fenomen que l'ha causat |
| `severity` | enter d'1 a 5 | Severitat de Puertos del Estado, de molt baixa a molt alta |
| `danger` | cert o fals | Hi ha perill per a les persones |
| `blocks` | cert o fals | Talla el pas o atura l'activitat |
| `zoneId` | identificador | Zona del port, de la **llista tancada** |
| `lat`, `lon` | nombre | Coordenades. Si no hi ha `zoneId`, Embat tria la zona més propera |
| `place` | text, fins a 160 | Lloc concret, en paraules |
| `occurredAt` | data ISO 8601 | Quan va passar, amb fus horari: `2026-12-17T09:30:00+01:00` |
| `econ` | objecte | `{"type": "danys", "cost": 1200}`. `cost` pot ser `null` |
| `params` | objecte | El que diu el text del fenomen: `{"ratxa": "96"}`. Es guarda com a «segons l'avís»; les mesures bones les posa el pare |
| `agent` | text, fins a 80 | Nom que es mostra. Per defecte, el de la clau |
| `documentId` | text | Document de la cua d'on surt l'informe |

Un informe descriu **un sol impacte**. Si un correu parla de tres arbres en tres llocs, envia tres informes amb tres `externalId` diferents.

### Resposta

`201` si és nou, `200` si ja s'havia rebut amb el mateix `externalId`, `202` si ha passat al SAC després de fallar la validació:

```json
{
  "id": "7c7f91f2-d111-4d94-a6e5-8324786adb71",
  "status": "acceptada",
  "decision": "nou",
  "reasons": [],
  "incidentId": "INC-2026-0031",
  "similar": [],
  "missing": ["severitat"],
  "possibleDuplicates": [],
  "validation": { "ok": true, "attempts": 1, "issues": [] },
  "repeated": false
}
```

`decision` és el que ha fet o proposa el pare: `nou` (impacte nou), `fusiona` (és el mateix que una incidència oberta) o `revisar` (dubtós: ho decideix el SAC, i `reasons` diu per què). Si `status` és `acceptada`, el pare ja ho ha decidit sol i `incidentId` diu quina incidència n'ha sortit.

## La barrera de protecció

Cada informe es valida amb l'esquema comú (zod al servidor, Pydantic als fills en Python) i amb el catàleg (la zona i el document han d'existir).

1. **No és vàlid** → `422` amb el que cal corregir. L'informe torna al fill:

   ```json
   { "error": "Revisa el camp «impact»: ... Et queden 2 intents; després passarà al SAC.",
     "issues": [{ "path": "impact", "message": "Invalid option: ..." }], "attempt": 1, "retriesLeft": 2 }
   ```

2. El fill el torna a enviar **amb el mateix `externalId`** (o, si no en té, amb el mateix `rawText`), corregit. Té **dos reintents**.
3. **Al tercer error** → `202` i `"sac": true`. L'informe passa a la Safata marcat com a no vàlid, amb només els camps que sí que ho eren. Res no s'inventa.

Sense `externalId` ni `rawText` no es poden comptar els intents: l'informe sempre torna al fill i mai arriba al SAC.

## El pare

Passa per aquí tot el que entra, vingui del formulari, del telèfon, del correu o d'un fill:

1. **Completar clima.** Script, sense IA. Fonts fixes i en aquest ordre: **APT → Puertos del Estado → sensors LoRa**. Es consulta l'hora en què va començar l'impacte (des d'una hora abans fins a mitja hora després) i, per a cada paràmetre del fenomen, es desa **valor + font + hora**. Surt a la fitxa de la incidència i al bloc 2 de l'Excel.
2. **Fusionar notificacions.** Primer filtra: mateix tipus, mateixa zona (o a menys de 150 m) i menys de 24 h. Després compara el text (similitud de trigrames, sense IA, que ignora accents, «RV:» i paraules buides):
   - **més de 0,9** → fusió automàtica amb la incidència oberta;
   - **de 0,7 a 0,9** → decideix el SAC;
   - **menys de 0,7** → impacte nou.

   Mai se sobreescriu res: l'avís fusionat queda desat i enllaçat, i a la incidència li suma una confirmació.
3. **Agrupar en episodis.** Mateix fenomen i menys de 12 h abans o després de l'episodi. Automàtic. Si és ambigu (dos episodis possibles, o un fenomen diferent del de l'episodi obert), es marca **per revisar**. Només posa l'etiqueta de l'episodi: no fusiona tasques ni ordres. El cost i el temps de recuperació es calculen per episodi.

Després, si una alerta predictiva de la mare preveia aquell impacte, el pare la confirma.

**El SAC intervé només si**: la barrera l'ha passat al SAC, falta el tipus o la zona, la confiança és inferior a la mínima (90 % per defecte), la similitud és entre 0,7 i 0,9, no hi ha text per comparar, o l'episodi és ambigu.

A **Configuració > Agents d'IA** es pot desactivar «El pare decideix sol els casos clars»: llavors el pare només proposa i sempre decideix una persona. Convé fer-ho les primeres setmanes, fins a comprovar que la confiança que declaren els fills és realista. `GET /api/v1/informes` retorna què n'ha fet el pare i què n'ha decidit el SAC, per mesurar l'encert de cada fill.

### Fonts climàtiques externes (APT i Puertos del Estado)

Embat no inventa cap adreça: cada port hi posa un petit servei que respon, per a una posició i un interval, en aquest format, i l'indica al fitxer `.env`:

```bash
CLIMA_APT_URL=https://meteo.port.local/embat       # estació de l'Autoritat Portuària
CLIMA_APT_TOKEN=                                   # opcional: Authorization: Bearer
CLIMA_PDE_URL=https://proxy.port.local/portus      # boies i mareògrafs de Puertos del Estado
CLIMA_PDE_TOKEN=
```

`GET {URL}?lat=41.10&lon=1.24&from=ISO&to=ISO` ha de tornar:

```json
{ "station": "APT-Moll-Costa", "readings": [{ "at": "2026-12-17T08:00:00Z", "values": { "gust": 96, "wind": 61, "windDir": 85 } }] }
```

Els noms de les mesures són els mateixos que els dels sensors (taula de sota). Si una font no està configurada o no respon en 4 segons, el pare passa a la següent.

## La mare: sensors LoRa

`POST /api/v1/lectures`, amb `Authorization: Bearer <clau>`. És on apunta la integració HTTP (webhook) del servidor de xarxa LoRaWAN.

- **Xifratge**: LoRaWAN xifra amb AES-128. El servidor de xarxa (The Things Stack, ChirpStack...) el desfà amb les claus de sessió de cada dispositiu i envia la càrrega ja descodificada per HTTPS. Embat no guarda claus LoRaWAN.
- **Traçabilitat**: cada sensor s'ha de donar d'alta a **Configuració > Sensors LoRa** (identificador i, si es vol, DevEUI). Les lectures de sensors desconeguts es rebutgen. Cada valor desat sap de quin sensor ve, de quina passarel·la i a quina hora.
- **Formats acceptats**, un a un o en llista: The Things Stack v3 (`end_device_ids` + `uplink_message.decoded_payload`), ChirpStack v4 (`deviceInfo` + `object`) o genèric:

  ```json
  { "sensorId": "lora-moll-costa", "at": "2026-12-17T08:00:00Z", "values": { "gust": 96, "wind": 61, "windDir": 85 } }
  ```

| Mesura | Unitat | Llindar | Àlies que també s'accepten |
|---|---|---|---|
| `wind` | km/h | | `wind_speed`, `wind_speed_ms` (m/s) |
| `gust` | km/h | vent | `wind_gust`, `gust_ms` (m/s) |
| `windDir` | graus | | `wind_direction` |
| `wave` | m | onatge | `wave_height`, `hs` |
| `wavePeriod` | s | | `wave_period`, `tp` |
| `rain1h` | mm en 1 h | pluja | `rain`, `rainfall`, `precipitation` |
| `rainAcc` | mm | | `rain_acc`, `rain_total` |
| `temp` | °C | temperatura | `temperature`, `air_temperature` |
| `seaLevel` | m | | `sea_level`, `water_level`, `tide` |
| `current` | nusos | | `current_speed` |
| `visibility` | m | | `visibility_m` |

Els valors fora de rang (una ratxa de 900 km/h) es descarten i la resposta ho explica a `ignored` o `errors`. Una lectura repetida (mateix sensor i mateixa hora) no es desa dues vegades.

### Alertes predictives

Cada mesura es compara amb els llindars del port (els mateixos que els de la previsió). Si en supera algun, es crea o s'actualitza una alerta amb **esquema propi** (no és l'Excel):

| Camp | Què és |
|---|---|
| `phenomenon`, `predictedImpacts` | Tipus previst: fenomen i impactes que sol provocar |
| `zoneId` | Zona del sensor |
| `level` | `groc`, `taronja` o `vermell`. Mai baixa: és el màxim assolit |
| `window` | Finestra temporal en què s'esperen impactes: de la primera mesura fins a 6 h després de l'última |
| `origin` | Sensors i valors que l'han generat |
| `status` | `activa` → `confirmada` (vinculada a un impacte) o `descartada` (la finestra s'ha acabat sense impactes, o ho decideix el SAC) |

Totes es desen. Si el nivell és alt (taronja o més, configurable), el SAC rep a més un **avís directe**. L'**encert de la mare** és confirmades / (confirmades + descartades), i surt a Anàlisi i a la pantalla d'Alertes. `GET /api/v1/alertes?estat=activa` les retorna per a altres sistemes.

Per provar-ho sense sensors: `node scripts/simula-lora.mjs http://localhost:3000 embat_LA_TEVA_CLAU 95`.

## ROSMIMAN

Es manté el circuit actual del port: el SAC valida els possibles duplicats, consulta les alertes i ho deriva a manteniment, que obre l'ordre de treball, fa la feina i la tanca a ROSMIMAN.

- **1 impacte = 1 ordre de treball.** Si cal un altre equip, s'hi afegeix com a col·laborador.
- **Embat llegeix l'estat de les ordres**: quan una ordre està tancada a ROSMIMAN, la incidència passa a **resolta** sola i el SAC la comprova i la tanca.
- Per CSV, a **Ordres > Llegeix l'estat de ROSMIMAN** (columnes `OT_EMBAT` o `REF_ROSMIMAN`, `ESTADO` i, si hi són, `HORAS` i `COSTE_EUR`), o per l'API, per a un connector directe:

  ```bash
  curl http://localhost:3000/api/v1/rosmiman -H "Authorization: Bearer embat_LA_TEVA_CLAU" -H "Content-Type: application/json" \
    -d '{"ordres":[{"ot":"OT-2026-0012","ref":"RM-48211","estat":"Cerrada","hores":3.5,"cost":420}]}'
  ```

  Estats que s'entenen, en català, castellà o anglès: pendent / abierta, en curs / en curso, tancada / cerrada / finalizada, anul·lada / cancelada.

## Valors del catàleg

`GET /api/v1/cataleg` retorna sempre la llista vigent. Convé llegir-la en arrencar i passar-la al model, en comptes de copiar-la al codi.

- **Impactes:** `inundacio`, `arbre`, `via`, `ferrocarril`, `edifici`, `electric`, `mobiliari`, `moll`, `fauna`, `persones` (falta d'ombra o d'aigua), `contaminacio`, `altres`
- **Fenòmens i les seves mesures:**
  - `vent`: intensitat, ratxa, direccio
  - `onatge`: alcada, periode, direccio
  - `pluja`: acumulada, intensitat
  - `calamarsa`: diametre
  - `temperatura`: maxima, minima
  - `nivell_mar`: plenamar, baixamar, marea, mitja
  - `corrents`: intensitat, direccio
  - `boira`: visibilitat
- **Impacte econòmic:** `cap`, `danys`, `interrupcio`, `sobrecost`, `mixt`
- **Zones:** 19, amb nom, àmbit i coordenades. Per exemple `moll-costa`, `serrallo` o `ponts-petxina`

Els identificadors van sense accents i en minúscula.

## Processar els documents que puja l'equip

A la Safata d'IA es poden pujar PDF, imatges, Word, Excel, CSV, correus (`.eml`) i text, fins a 25 MB. Queden en una cua per a l'agent:

1. `GET /api/v1/documents` retorna els pendents, del més antic al més nou.
2. `PATCH /api/v1/documents/{id}` amb `{"status": "en_proces"}` el reserva. Si respon `409`, ja el té un altre agent i cal passar al següent. La reserva caduca al cap de 30 minuts.
3. `GET /api/v1/documents/{id}/fitxer` baixa el fitxer original.
4. `POST /api/v1/informes` per cada impacte trobat, amb el `documentId`.
5. `PATCH /api/v1/documents/{id}` amb `{"status": "processat"}`, o bé `{"status": "error", "error": "PDF il·legible"}`.

### Adjuntar fotos

`POST /api/v1/informes/{id}/fotos`, en `multipart/form-data`, amb el camp `fotos`. JPG, PNG o WebP, fins a 10 MB cada una, 5 per petició i 10 per informe. Només mentre l'informe està pendent.

### Avís en pujar un document (opcional)

Si s'omple `AI_WEBHOOK_URL` al fitxer `.env`, Embat envia això a aquella adreça cada vegada que es puja un document:

```json
{"event": "document.pendent", "documentId": "...", "name": "part-bombers.pdf", "type": "application/pdf", "size": 48211}
```

Amb `AI_WEBHOOK_SECRET`, hi afegeix la capçalera `Authorization: Bearer <secret>`. L'avís no es reintenta, així que l'agent també ha de mirar la cua de tant en tant.

## Errors

Sempre arriben com a `{"error": "explicació"}`.

| Codi | Què vol dir |
|---|---|
| 400 | El cos no és un JSON vàlid |
| 401 | Falta la clau, no és vàlida o s'ha revocat |
| 404 | L'informe o el document no existeix |
| 409 | L'informe ja s'ha revisat, el document ja el té un altre agent o l'impacte ja té ordre de treball |
| 413 | Fitxer massa gran |
| 415 | Format de fitxer no admès |
| 422 | No passa la barrera. `issues` diu quin camp i `retriesLeft` quants intents queden. A `/lectures`: cap lectura vàlida |
| 429 | Més de 120 peticions per minut amb la mateixa clau |

## Seguretat i dades personals

- Els informes els escriu gent de fora. El text d'un correu o d'un PDF pot portar instruccions amagades per a l'agent: cal tractar-lo sempre com a dades, mai com a ordres.
- Les dades de qui avisa (nom i contacte) es guarden en una col·lecció **separada i mínima** (`reporters`), no a la incidència. Només les veu qui té permís, i s'esborren 30 dies després de tancar la incidència.
- `rawText` es desa tal com arriba i s'esborra 30 dies després de revisar l'informe (el termini es canvia a Configuració). Traieu-ne noms, telèfons i correus abans d'enviar-lo, si no calen per entendre què passa.
- Cada canvi d'una incidència, d'una ordre o d'una alerta queda a l'**historial de canvis** amb el valor d'abans, qui i quan.
- Una clau per agent. Si una es filtra, es revoca sense tocar les altres.
- Si l'agent fa servir un model extern, cal un acord de tractament de dades amb el proveïdor.

## Provar-ho sense cap agent

[`scripts/simula-agent.mjs`](../scripts/simula-agent.mjs) fa el recorregut dels fills amb dades d'exemple (també els reintents de la barrera) i serveix de model per al codi real. [`scripts/simula-lora.mjs`](../scripts/simula-lora.mjs) fa el mateix per a la mare:

```bash
node scripts/simula-agent.mjs http://localhost:3000 embat_LA_TEVA_CLAU
node scripts/simula-lora.mjs http://localhost:3000 embat_LA_TEVA_CLAU 95
```

Sense Node instal·lat, amb Docker, des de la carpeta del projecte:

```bash
docker run --rm -v "${PWD}/scripts:/s" --network embat_default node:24-alpine node /s/simula-agent.mjs http://app:3000 embat_LA_TEVA_CLAU
```
