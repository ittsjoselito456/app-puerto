import type { ImpactId, LevelId, PhenomenonId, StatusId } from "./domain";

/** Textos de la part pública. El tauler intern és en català. */
export const LANGS = { ca: "Català", es: "Castellano", en: "English" } as const;
export type Lang = keyof typeof LANGS;
export const LOCALE: Record<Lang, string> = { ca: "ca-ES", es: "es-ES", en: "en-GB" };

const ca = {
  title: "Què has vist?", sub: "Avisa'ns d'un problema causat pel temps al port o al Port-Ciutat. Sense registrar-te.",
  danger112: "Si algú està en perill, truca primer al 112.", call: "Truca al 112",
  event: (level: string, ph: string) => `Avís ${level} per ${ph} al port. Vés amb compte.`, closed: "Tancat ara mateix", limited: "Pas limitat",
  step: (n: number) => `Pas ${n} de 3`, back: "Enrere", next: "Continua",
  where: "On és?", gps: "Soc aquí mateix", gpsBusy: "Buscant on ets...", gpsOut: "Sembla que no ets al port. Marca el lloc al mapa.", gpsNo: "No hem pogut saber on ets. Marca el lloc al mapa.",
  map: "Toca el mapa per marcar el punt exacte", zone: "O tria la zona", zonePick: "Tria una zona", port: "Recinte portuari", city: "Port-Ciutat", place: "Com ho trobarem?", placeHint: "Per exemple: davant de la nau 4", optional: "opcional",
  known: "Potser ja ho sabem", knownText: (t: string) => `Ens en van avisar a les ${t}, molt a prop d'aquí.`, same: "Sí, és això mateix", other: "No, és una altra cosa",
  details: "Explica'ns una mica més", danger: "Pot fer mal a algú?", blocks: "Talla el pas o impedeix treballar?", yes: "Sí", no: "No",
  photo: "Fes una foto", photoMore: "Una altra", photoHint: "Ajuda molt. N'esborrem la ubicació i les dades del mòbil abans d'enviar-la.", remove: "Treu la foto", text: "Què cal saber?",
  who: "Qui ets?", citizen: "Visitant o veí/na", worker: "Treballo al port", staff: "Autoritat Portuària", contact: "Vols que et puguem trucar o escriure?", name: "Nom", reach: "Telèfon o correu",
  privacy: "Les dades de contacte són opcionals. Només les veu qui coordina la incidència i s'esborren soles després de tancar-la. Responsable: Autoritat Portuària de Tarragona.",
  send: "Envia l'avís", thanks: "Gràcies! Ja el tenim", thanksSame: "Gràcies! Hem sumat el teu avís", thanksText: "Et direm aquí com avança. Desa aquest codi si ho vols consultar des d'un altre lloc.", code: "El teu codi", follow: "Segueix l'avís", again: "Avisa d'una altra cosa",
  queued: "Desat al mòbil", queuedText: "Ara no hi ha cobertura. L'avís s'enviarà sol quan torni la connexió. Deixa aquesta pàgina oberta o torna-hi més tard.", pending: (n: number) => (n === 1 ? "1 avís pendent d'enviar" : `${n} avisos pendents d'enviar`), retry: "Torna-ho a provar",
  mine: "Els teus avisos", team: "Soc de l'equip del port", tracking: "Seguiment de l'avís", confirmed: (n: number) => (n === 1 ? "1 persona més ho ha confirmat" : `${n} persones més ho han confirmat`), missing: "No trobem cap avís amb aquest codi", missingText: "Comprova que l'has escrit bé.", copy: "Copia l'enllaç", copied: "Enllaç copiat",
  impact: { inundacio: "Aigua acumulada", arbre: "Arbre o branca caiguda", via: "Pas o carrer tallat", ferrocarril: "Via del tren", edifici: "Edifici o magatzem", electric: "Cables o llums", mobiliari: "Senyal, tanca o banc", moll: "Moll o vaixell", fauna: "Animals ferits o morts", persones: "Falta ombra o aigua", contaminacio: "Abocament o brutícia", altres: "Una altra cosa" } as Record<ImpactId, string>,
  status: { nova: "Rebut", validada: "Comprovat", en_curs: "Hi estem treballant", resolta: "Arreglat", tancada: "Arreglat i comprovat", descartada: "Revisat" } as Record<StatusId, string>,
  statusText: { nova: "L'avís ha arribat i aviat el mirarà una persona.", validada: "Ja hi ha un equip assignat.", en_curs: "Un equip s'hi ha posat.", resolta: "Ja està resolt. Gràcies per avisar.", tancada: "Ja està resolt i comprovat. Gràcies per avisar.", descartada: "L'hem mirat i no cal cap actuació. Gràcies per avisar." } as Record<StatusId, string>,
  level: { groc: "groc", taronja: "taronja", vermell: "vermell" } as Record<LevelId, string>,
  phenomenon: { vent: "vent fort", onatge: "temporal de mar", pluja: "pluja intensa", calamarsa: "calamarsa", temperatura: "calor extrema", nivell_mar: "pujada del nivell del mar", corrents: "corrents forts", boira: "boira" } as Record<PhenomenonId, string>,
  steps: {} as Record<string, string>,
};
type Dict = typeof ca;

const es: Dict = {
  title: "¿Qué has visto?", sub: "Avísanos de un problema causado por el tiempo en el puerto o en el Port-Ciutat. Sin registrarte.",
  danger112: "Si alguien está en peligro, llama primero al 112.", call: "Llama al 112",
  event: (level, ph) => `Aviso ${level} por ${ph} en el puerto. Ve con cuidado.`, closed: "Cerrado ahora mismo", limited: "Paso limitado",
  step: (n) => `Paso ${n} de 3`, back: "Atrás", next: "Continuar",
  where: "¿Dónde está?", gps: "Estoy aquí mismo", gpsBusy: "Buscando dónde estás...", gpsOut: "Parece que no estás en el puerto. Marca el lugar en el mapa.", gpsNo: "No hemos podido saber dónde estás. Marca el lugar en el mapa.",
  map: "Toca el mapa para marcar el punto exacto", zone: "O elige la zona", zonePick: "Elige una zona", port: "Recinto portuario", city: "Port-Ciutat", place: "¿Cómo lo encontraremos?", placeHint: "Por ejemplo: delante de la nave 4", optional: "opcional",
  known: "Puede que ya lo sepamos", knownText: (t) => `Nos avisaron a las ${t}, muy cerca de aquí.`, same: "Sí, es eso mismo", other: "No, es otra cosa",
  details: "Cuéntanos un poco más", danger: "¿Puede hacer daño a alguien?", blocks: "¿Corta el paso o impide trabajar?", yes: "Sí", no: "No",
  photo: "Haz una foto", photoMore: "Otra más", photoHint: "Ayuda mucho. Borramos la ubicación y los datos del móvil antes de enviarla.", remove: "Quita la foto", text: "¿Qué hay que saber?",
  who: "¿Quién eres?", citizen: "Visitante o vecino/a", worker: "Trabajo en el puerto", staff: "Autoridad Portuaria", contact: "¿Quieres que te podamos llamar o escribir?", name: "Nombre", reach: "Teléfono o correo",
  privacy: "Los datos de contacto son opcionales. Solo los ve quien coordina la incidencia y se borran solos después de cerrarla. Responsable: Autoridad Portuaria de Tarragona.",
  send: "Enviar el aviso", thanks: "¡Gracias! Ya lo tenemos", thanksSame: "¡Gracias! Hemos sumado tu aviso", thanksText: "Aquí te diremos cómo avanza. Guarda este código si quieres consultarlo desde otro sitio.", code: "Tu código", follow: "Sigue el aviso", again: "Avisar de otra cosa",
  queued: "Guardado en el móvil", queuedText: "Ahora no hay cobertura. El aviso se enviará solo cuando vuelva la conexión. Deja esta página abierta o vuelve más tarde.", pending: (n) => (n === 1 ? "1 aviso pendiente de enviar" : `${n} avisos pendientes de enviar`), retry: "Volver a probar",
  mine: "Tus avisos", team: "Soy del equipo del puerto", tracking: "Seguimiento del aviso", confirmed: (n) => (n === 1 ? "1 persona más lo ha confirmado" : `${n} personas más lo han confirmado`), missing: "No encontramos ningún aviso con este código", missingText: "Comprueba que lo has escrito bien.", copy: "Copia el enlace", copied: "Enlace copiado",
  impact: { inundacio: "Agua acumulada", arbre: "Árbol o rama caída", via: "Paso o calle cortada", ferrocarril: "Vía del tren", edifici: "Edificio o almacén", electric: "Cables o luces", mobiliari: "Señal, valla o banco", moll: "Muelle o barco", fauna: "Animales heridos o muertos", persones: "Falta sombra o agua", contaminacio: "Vertido o suciedad", altres: "Otra cosa" },
  status: { nova: "Recibido", validada: "Comprobado", en_curs: "Estamos en ello", resolta: "Arreglado", tancada: "Arreglado y comprobado", descartada: "Revisado" },
  statusText: { nova: "El aviso ha llegado y pronto lo mirará una persona.", validada: "Ya hay un equipo asignado.", en_curs: "Un equipo se ha puesto con ello.", resolta: "Ya está resuelto. Gracias por avisar.", tancada: "Ya está resuelto y comprobado. Gracias por avisar.", descartada: "Lo hemos mirado y no hace falta actuar. Gracias por avisar." },
  level: { groc: "amarillo", taronja: "naranja", vermell: "rojo" },
  phenomenon: { vent: "viento fuerte", onatge: "temporal de mar", pluja: "lluvia intensa", calamarsa: "granizo", temperatura: "calor extremo", nivell_mar: "subida del nivel del mar", corrents: "corrientes fuertes", boira: "niebla" },
  steps: { "Avís rebut": "Aviso recibido", "Avís comprovat. Ja té un equip assignat.": "Aviso comprobado. Ya tiene un equipo asignado.", "Actuació iniciada": "Actuación iniciada", "Incidència resolta": "Incidencia resuelta", "Comprovada i tancada": "Comprobada y cerrada", "L'avís s'ha tornat a obrir": "El aviso se ha vuelto a abrir", "Avís revisat: no cal cap actuació": "Aviso revisado: no hace falta actuar", "Ja teníem aquest avís. S'ha afegit a l'anterior.": "Ya teníamos este aviso. Se ha añadido al anterior." },
};

const en: Dict = {
  title: "What have you seen?", sub: "Tell us about a weather-related problem at the port or Port-Ciutat. No sign-up needed.",
  danger112: "If someone is in danger, call 112 first.", call: "Call 112",
  event: (level, ph) => `${level} alert for ${ph} at the port. Take care.`, closed: "Closed right now", limited: "Restricted access",
  step: (n) => `Step ${n} of 3`, back: "Back", next: "Continue",
  where: "Where is it?", gps: "I'm right here", gpsBusy: "Finding where you are...", gpsOut: "You don't seem to be at the port. Mark the place on the map.", gpsNo: "We couldn't find where you are. Mark the place on the map.",
  map: "Tap the map to mark the exact spot", zone: "Or choose the area", zonePick: "Choose an area", port: "Port area", city: "Port-Ciutat", place: "How will we find it?", placeHint: "For example: in front of warehouse 4", optional: "optional",
  known: "We may already know", knownText: (t) => `Someone reported this at ${t}, very close to here.`, same: "Yes, that's it", other: "No, it's something else",
  details: "Tell us a little more", danger: "Could it hurt someone?", blocks: "Does it block the way or stop work?", yes: "Yes", no: "No",
  photo: "Take a photo", photoMore: "Another", photoHint: "It helps a lot. We remove its location and phone details before sending.", remove: "Remove photo", text: "What should we know?",
  who: "Who are you?", citizen: "Visitor or local", worker: "I work at the port", staff: "Port Authority", contact: "Would you like us to be able to reach you?", name: "Name", reach: "Phone or email",
  privacy: "Contact details are optional. Only the coordinators see them, and they are deleted automatically after the case is closed. Controller: Port Authority of Tarragona.",
  send: "Send report", thanks: "Thank you! We've got it", thanksSame: "Thank you! We've added your report", thanksText: "We'll show the progress here. Save this code if you want to check from somewhere else.", code: "Your code", follow: "Follow your report", again: "Report something else",
  queued: "Saved on your phone", queuedText: "There's no signal right now. Your report will send itself when the connection is back. Keep this page open or come back later.", pending: (n) => (n === 1 ? "1 report waiting to be sent" : `${n} reports waiting to be sent`), retry: "Try again",
  mine: "Your reports", team: "I'm on the port team", tracking: "Report progress", confirmed: (n) => (n === 1 ? "1 more person has confirmed it" : `${n} more people have confirmed it`), missing: "We can't find a report with this code", missingText: "Check that you typed it correctly.", copy: "Copy link", copied: "Link copied",
  impact: { inundacio: "Flooding", arbre: "Fallen tree or branch", via: "Blocked road or path", ferrocarril: "Railway", edifici: "Building or warehouse", electric: "Cables or lights", mobiliari: "Sign, fence or bench", moll: "Quay or ship", fauna: "Injured or dead animals", persones: "No shade or water", contaminacio: "Spill or waste", altres: "Something else" },
  status: { nova: "Received", validada: "Checked", en_curs: "We're working on it", resolta: "Fixed", tancada: "Fixed and checked", descartada: "Reviewed" },
  statusText: { nova: "Your report has arrived and someone will look at it soon.", validada: "A team has been assigned.", en_curs: "A team is on it.", resolta: "It's been fixed. Thanks for telling us.", tancada: "It's been fixed and checked. Thanks for telling us.", descartada: "We've looked at it and no action is needed. Thanks for telling us." },
  level: { groc: "Yellow", taronja: "Orange", vermell: "Red" },
  phenomenon: { vent: "strong wind", onatge: "rough seas", pluja: "heavy rain", calamarsa: "hail", temperatura: "extreme heat", nivell_mar: "high sea level", corrents: "strong currents", boira: "fog" },
  steps: { "Avís rebut": "Report received", "Avís comprovat. Ja té un equip assignat.": "Report checked. A team has been assigned.", "Actuació iniciada": "Work started", "Incidència resolta": "Problem fixed", "Comprovada i tancada": "Checked and closed", "L'avís s'ha tornat a obrir": "The report has been reopened", "Avís revisat: no cal cap actuació": "Report reviewed: no action needed", "Ja teníem aquest avís. S'ha afegit a l'anterior.": "We already had this report. Yours has been added to it." },
};
export const TEXTS: Record<Lang, Dict> = { ca, es, en };
export type PublicTexts = Dict;
