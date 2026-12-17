import "server-only";
import { EventEmitter } from "node:events";

/** Canal intern de canvis. Cada pantalla oberta l'escolta per SSE i es refresca sola. */
export type Topic = "incidencies" | "episodis" | "ordres" | "zones" | "avisos" | "safata" | "meteo" | "configuracio" | "alertes" | "sensors" | "trucades";
export interface Change { topic: Topic; id?: string; nova?: boolean }

const g = globalThis as unknown as { __bus?: EventEmitter };
g.__bus ??= new EventEmitter().setMaxListeners(500);
export const bus = g.__bus;
export const publish = (c: Change) => void bus.emit("change", c);