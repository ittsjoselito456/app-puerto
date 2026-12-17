# Embat

Resiliència climàtica i gestió d'incidències del Port de Tarragona. Repte 3 de la Hackató Smart Port Logistics 2026.

Tothom avisa per un sol lloc, l'equip del port ho veu al mateix mapa i cada temporal queda mesurat: què ha passat, qui ho ha arreglat, quant ha trigat i què ha costat.

## Engegar-ho

Cal [Docker Desktop](https://www.docker.com/products/docker-desktop/). Des d'aquesta carpeta:

```bash
docker compose up -d --build
```

Obre **http://localhost:3000**. La primera vegada triga uns minuts i necessita internet. Arrenca amb dades d'exemple i s'hi entra triant un perfil, sense contrasenya.

| Per a | Comanda |
|---|---|
| Aturar-ho (les dades es conserven) | `docker compose down` |
| Veure què passa | `docker compose logs -f app` |
| Tornar a les dades d'exemple inicials | Configuració > Reinicia la demostració |
| Esborrar-ho tot, també la base de dades | `docker compose down -v` |

En mode demostració hi pot entrar qualsevol que estigui a la mateixa xarxa: no hi posis dades reals.

Si el port 3000 està ocupat, copia `.env.example` com a `.env` i canvia `PORT` i `PUBLIC_URL`.

## Demostració en cinc minuts

1. **Avisar.** Obre `/avisa` en un mòbil i envia una foto d'un arbre caigut. Són tres passos, en català, castellà o anglès, sense registrar-se.
2. **Veure-ho.** Entra com a *Coordinació SAC*. L'avís surt al mapa a l'instant, amb la prioritat ja calculada.
3. **Assignar.** Obre'l i prem «Comprova i assigna». Es crea l'ordre de treball i l'equip la veu a l'instant.
4. **Resoldre.** Entra com a *Cap de manteniment*, marca els passos i tanca la feina. Qui havia avisat ho veu al seu enllaç.
5. **Aprendre.** Entra com a *Direcció* i obre Anàlisi: zones que es repeteixen, temps de resposta, cost i encert del mòdul d'IA. Baixa l'Excel de Puertos del Estado.
6. **Anticipar-se.** Obre *Alertes i sensors*: els sensors LoRa del port han detectat el temporal, han avisat el SAC i cada alerta s'ha confirmat quan ha arribat un impacte a la seva zona.

Perquè un mòbil hi entri, ha d'estar a la mateixa xarxa. Posa a `.env` `PUBLIC_URL=http://IP-DE-L-ORDINADOR:3000` i torna a executar la comanda d'arrencada: així els codis QR també hi porten. El botó d'ubicació del mòbil només funciona amb HTTPS. Sense, es marca el punt al mapa.

## Com resol el repte

| El problema | La resposta |
|---|---|
| Les trucades s'apunten a mà mentre la persona parla | Número de Twilio: la veu de qui truca es transcriu en directe a la pantalla del SAC, el formulari s'omple sol i, en penjar, l'informe passa per la barrera i el pare |
| Els avisos arriben per telèfon, correu i formularis diferents | Un sol registre per a web, codi QR, telèfon, correu, tauler i agents d'IA, amb el canal sempre anotat |
| El formulari actual té una desena de camps obligatoris | Tres passos: què passa, on és i si hi ha perill. La resta la completa l'equip |
| Cada equip descriu les coses a la seva manera | Vocabulari únic, alineat amb l'Excel de Puertos del Estado, que es baixa ja omplert |
| El mateix arbre genera deu trucades | Filtra per zona, hora i tipus i compara el text: si coincideix més d'un 90 % els fusiona sol, entre el 70 % i el 90 % ho decideix el SAC |
| No se sap què és urgent | Prioritat calculada amb severitat, importància de la zona, perill i activitat tallada |
| Recinte i Port-Ciutat es gestionen per separat | Les 19 zones al mateix mapa, amb l'estat de cada una en directe |
| Costa coordinar tants agents | Responsable únic, col·laboradors, avisos interns amb confirmació de lectura i protocol per fases |
| Ningú sap com ha acabat el que va avisar | Enllaç de seguiment públic amb cada pas |
| Les ordres s'entren a mà a ROSMIMAN | 1 impacte = 1 ordre, creada sola i exportada en CSV. Embat en llegeix l'estat (CSV o API): ordre tancada, incidència resolta |
| Es reacciona tard | Previsió a 48 hores i sensors LoRa propis comparats amb els llindars del port. Alertes predictives que avisen el SAC i mesuren el seu encert |
| Les dades del temporal s'apunten a mà | El pare completa cada impacte amb mesures de fonts fixes (APT, Puertos del Estado, sensors LoRa), amb font i hora |
| No es pot demostrar què costa no actuar | Cost d'inactivitat per zona i episodi, corba de recuperació i punts que es repeteixen |
| Sense cobertura al moll, l'avís es perd | Es desa al mòbil i s'envia sol quan torna la connexió |

### Aspectes econòmics

- **Cost d'inactivitat** = hores afectades × cost per hora de la zona × part d'activitat perduda (100 % si està aturada, 40 % si està limitada). Els valors es canvien a Configuració.
- **Implantar-ho i mantenir-ho:** un sol ordinador o servidor petit, programari lliure i sense llicències per usuari. La previsió ve d'Open-Meteo, gratuïta per a ús no comercial: cal revisar-ne les condicions abans d'un ús oficial. El mateix passa amb els mapes d'OpenStreetMap.

### Aspectes jurídics

- **Responsabilitats:** cada canvi queda registrat amb qui i quan, i cada incidència té un sol responsable.
- **Intercanvi de dades:** una entitat externa, com l'Ajuntament, veu només les incidències on participa, sense costos ni dades personals.
- **Protecció de dades:** es pot avisar de manera anònima. Les fotos perden la ubicació i les metadades. El nom i el contacte es guarden en una col·lecció a part, mínima, que només llegeix qui hi té permís, i s'esborren 30 dies després de tancar la incidència. Els documents que es pugen a la Safata d'IA no s'esborren sols.
- **Traçabilitat:** cada canvi d'una incidència, una ordre o una alerta queda a l'historial amb el valor d'abans. Cada mesura climàtica diu de quina font, sensor i hora ve.
- **Abans d'obrir-ho al públic** falten l'avís legal, el registre de l'activitat de tractament i l'acord d'intercanvi amb cada entitat. Són decisions de l'Autoritat Portuària.

## Perfils

| Perfil | Què fa |
|---|---|
| Administració | Tot, més configuració, accessos i claus dels agents |
| Coordinació | Comprova, assigna i tanca incidències, i porta els episodis |
| Equip operatiu | Actualitza incidències, ordres de treball i zones |
| Entitat externa | Veu on participa, hi afegeix notes i fotos, i resol només el que té assignat |
| Direcció | Consulta, anàlisi i informes |

## Mòdul d'IA

Segueix l'esquema final del repte ([docs/esquema-modul-ia.png](docs/esquema-modul-ia.png)). La guia per a l'equip que dissenya els agents és a [docs/AGENTS-IA.md](docs/AGENTS-IA.md).

![Esquema del mòdul d'IA](docs/esquema-modul-ia.png)

| Peça de l'esquema | On és |
|---|---|
| Fills (web, correu) | Formulari `/avisa` i API `POST /api/v1/informes`. Base en Python amb Pydantic: [agents/python](agents/python) |
| Fill trucada | Twilio Real-Time Transcription: [src/lib/calls.ts](src/lib/calls.ts), [src/lib/fill-trucada.ts](src/lib/fill-trucada.ts) (per regles, en directe) i [src/lib/fill-ia.ts](src/lib/fill-ia.ts) (amb IA, en penjar) |
| Barrera de protecció | [src/lib/barrier.ts](src/lib/barrier.ts) i l'esquema comú a [src/lib/schemas.ts](src/lib/schemas.ts): torna al fill com a màxim 2 vegades i després passa al SAC |
| Pare: 1 · completar clima | [src/lib/climate.ts](src/lib/climate.ts): APT → Puertos del Estado → LoRa, amb valor, font i hora |
| Pare: 2 · fusionar notificacions | [src/lib/pare.ts](src/lib/pare.ts) i [src/lib/similarity.ts](src/lib/similarity.ts): més de 0,9 fusiona, 0,7-0,9 el SAC, menys de 0,7 nou |
| Pare: 3 · agrupar esdeveniments | [src/lib/pare-rules.ts](src/lib/pare-rules.ts): mateix fenomen i 12 h; si és ambigu, «revisar» |
| Mare (xarxa LoRa) | [src/lib/lora.ts](src/lib/lora.ts) i [src/lib/mare.ts](src/lib/mare.ts), API `POST /api/v1/lectures` (The Things Stack, ChirpStack o genèric) |
| Alertes predictives | [src/lib/alert-rules.ts](src/lib/alert-rules.ts): esquema propi, activa → confirmada o descartada, avís directe al SAC si el nivell és alt |
| Base de dades | Impactes, episodis, alertes i historial de canvis (`changes`). Dades de qui avisa a part (`reporters`) |
| Circuit actual del port | SAC (Safata i fitxa), Ordres i ROSMIMAN ([src/lib/rosmiman.ts](src/lib/rosmiman.ts)): 1 impacte = 1 ordre, ordre tancada → impacte resolt |

Els llindars de l'esquema (2 reintents, 0,7, 0,9, 12 h) són a [src/lib/pare-rules.ts](src/lib/pare-rules.ts). El SAC només intervé en els casos dubtosos; a Configuració es pot fer que el pare només proposi i decideixi sempre una persona.

## Trucades en directe

El SAC veu el que diu qui truca mentre parla, a **Trucades en directe**, i el formulari de la incidència s'omple sol: tipus, zona de la llista tancada, perill i si talla el pas.

1. Un número de [Twilio](https://www.twilio.com) amb veu. A «A call comes in»: `https://LA-TEVA-ADREÇA/api/telefon/entrada` (HTTP POST). A «Call status changes»: `https://LA-TEVA-ADREÇA/api/telefon/estat`.
2. Al `.env` o a Vercel: `TWILIO_AUTH_TOKEN` (obligatori: es comprova la firma de cada petició de Twilio) i `TWILIO_FORWARD_TO`, el telèfon del SAC. Sense telèfon del SAC, una locució demana a qui truca que expliqui què passa i on.
3. Idioma: castellà per defecte. Per al català, `TWILIO_STT_LANG=ca-ES` i `TWILIO_STT_MODEL=chirp_3`.
4. Opcional: `ANTHROPIC_API_KEY`, perquè en penjar l'informe el faci la IA. Sense, es fa per regles i sempre el revisa el SAC.

Com funciona: en començar, una locució avisa que la trucada es transcriu (RGPD). Twilio transcriu **només la veu de qui truca** i n'envia cada frase per HTTP, sense WebSockets, i per això funciona a Vercel. Si el SAC crea la incidència durant la trucada, queda enllaçada. Si no, en penjar el fill de trucades fa l'informe i l'envia a la barrera: si no és vàlid, la IA el torna a fer amb els errors, com a màxim dues vegades. Després el pare decideix. El número i la transcripció s'esborren al cap de 30 dies.

Per provar-ho sense telèfon, amb el mateix `TWILIO_AUTH_TOKEN` que té l'aplicació i l'adreça de `PUBLIC_URL`:

```bash
node scripts/simula-trucada.mjs http://localhost:3000 EL_TEU_TWILIO_AUTH_TOKEN ca
```

## Publicar-ho a Vercel

1. Base de dades a **MongoDB Atlas** (el pla gratuït basta). A Network Access, permet `0.0.0.0/0`: Vercel no té adreces fixes.
2. Importa el projecte a Vercel. Variables d'entorn: `MONGODB_URI` (la d'Atlas), `MONGODB_DB=embat`, `PUBLIC_URL=https://el-teu-projecte.vercel.app`, `CRON_SECRET` (una cadena llarga qualsevol) i, per a l'ús real, `DEMO_MODE=false`, `ADMIN_EMAIL` i `ADMIN_PASSWORD`. Les de Twilio, IA i clima, si les feu servir.
3. **Atenció:** amb `DEMO_MODE=true`, qualsevol persona amb l'adreça hi entra sense contrasenya.

Què canvia a Vercel respecte de Docker:

- Les pantalles es refresquen cada 8 segons en lloc de rebre els canvis a l'instant: a Vercel cada petició pot anar a una instància diferent. La de trucades en curs, cada segon i mig.
- Les tasques periòdiques (esborrar dades personals, tancar alertes, previsió) les fa Vercel Cron un cop al dia (`vercel.json`). Les alertes caducades també es tanquen en obrir les pantalles.
- La feina que no ha de fer esperar (dades climàtiques, informe en penjar) es fa amb `after()`.
- Una petició no pot passar de 4,5 MB: les fotos ja es redueixen al mòbil, però els documents grans de la Safata no hi caben, si no s'activa `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`.

## Ús real

Copia `.env.example` com a `.env` i, abans de la primera arrencada, omple:

```bash
DEMO_MODE=false
ADMIN_EMAIL=algu@exemple.cat
ADMIN_PASSWORD=          # 10 caràcters o més
MONGO_PASSWORD=          # només lletres i números
PUBLIC_URL=https://embat.exemple.cat
DOMAIN=embat.exemple.cat
```

```bash
docker compose --profile https up -d --build
```

El certificat es demana sol, si el domini apunta al servidor i els ports 80 i 443 hi arriben. La base de dades comença buida, amb les zones i els equips, i la previsió és la real.

Després, a Configuració:

1. Dona accés a cada persona.
2. Posa el correu de cada equip. Les assignacions i els avisos s'envien també per correu si omples les variables `SMTP_` del fitxer `.env`.
3. Ajusta els terminis, els llindars i el cost per hora. **Els que porta són valors de partida, no dades del port.**

Si ja has engegat la demostració en aquell ordinador, fes abans `docker compose down -v`: si no, hi quedarien les dades d'exemple i la clau antiga.

Per al mòdul d'IA, a més:

4. Dona d'alta els sensors LoRa a **Configuració > Sensors LoRa** i apunta la integració HTTP del servidor de xarxa a `/api/v1/lectures` amb una clau d'agent.
5. Si l'Autoritat Portuària i Puertos del Estado tenen un servei de dades per al pas 1 del pare, posa'n les adreces a `CLIMA_APT_URL` i `CLIMA_PDE_URL` (format a [docs/AGENTS-IA.md](docs/AGENTS-IA.md)). Sense, el pare fa servir només els sensors LoRa.

**Actualitzar una instal·lació anterior.** En arrencar, Embat trasllada sol el nom i el contacte de qui avisa a la col·lecció separada. Per veure els sensors i les alertes de demostració, reinicia la demostració a Configuració.

**Còpia de seguretat** (la demana la clau de la base de dades en executar-la):

```bash
docker compose exec mongo mongodump -u embat --authenticationDatabase admin --archive=/tmp/copia.gz --gzip
docker compose cp mongo:/tmp/copia.gz ./copia.gz
```

## Com està fet

- **Next.js 16** amb React 19 i TypeScript: el tauler, el formulari públic i l'API són una sola aplicació.
- **MongoDB 8**, amb índexs geogràfics per trobar avisos propers i GridFS per a fotos i documents. No és accessible des de fora de Docker.
- **Temps real** amb Server-Sent Events. Si es talla la connexió, es refresca sol cada 30 segons.
- **Seguretat:** contrasenyes amb scrypt, permisos comprovats al servidor, límit de peticions al formulari públic i fitxers validats pel contingut.

```
src/app/(tauler)   pantalles internes
src/app/avisa      formulari i seguiment públics
src/app/api/telefon webhooks de Twilio (trucades en directe)
src/app/api        API del tauler, pública i d'agents (v1)
src/lib            regles de negoci, base de dades, vocabulari i mòdul d'IA (barrera, pare, mare)
src/components     peces de la interfície
tests              proves
agents/python      esquema Pydantic i base per als fills en Python
docs               guia dels agents i esquema del mòdul d'IA
```

### Proves

Amb Node 22 o superior:

```bash
npm ci
npm test
node tests/recorregut.mjs http://localhost:3000
```

```bash
node tests/recorregut-ia.mjs http://localhost:3000
cd agents/python && python -m unittest -v
```

La primera comprova els càlculs i les regles del mòdul d'IA (similitud, episodis, barrera, LoRa, alertes, ROSMIMAN). La segona recorre tota l'aplicació, des de l'avís fins a l'Excel, i la tercera el mòdul d'IA: barrera, pare, mare, RGPD i ROSMIMAN. Totes dues necessiten el mode demostració i **reinicien les dades d'exemple**. L'última prova l'esquema Pydantic dels fills.

## Límits coneguts

- Està pensat per a una sola instància de l'aplicació. Per repartir-la en diverses caldria compartir el canal de temps real i el límit de peticions.
- ROSMIMAN es connecta amb CSV en tots dos sentits i amb una API pròpia (`/api/v1/rosmiman`) preparada per a un connector. Per fer-ho directe cal conèixer l'API de ROSMIMAN.
- Les fonts climàtiques de l'APT i de Puertos del Estado necessiten un petit servei que respongui en el format d'Embat: no hi ha cap API pública estable per consultar-les directament.
- La similitud de text és de caràcters, no de significat: dues frases que diuen el mateix amb paraules molt diferents queden per sota de 0,7 i es tracten com a impactes nous. A la fitxa, el SAC veu igualment els avisos propers del mateix tipus.
- La posició dels Ponts Petxina al mapa és aproximada.
- La transcripció de trucades depèn del soroll i de l'idioma configurat: una persona que parla en català amb el model en castellà s'entén pitjor. La IA i el SAC treballen sobre el text, no sobre l'àudio, que no es desa.
- El tauler és en català. El formulari públic, en català, castellà i anglès.
- MongoDB 8 necessita un processador amb AVX, que no tenen alguns equips antics o virtuals.

Mapes: © col·laboradors d'OpenStreetMap.
