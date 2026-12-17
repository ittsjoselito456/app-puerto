import "server-only";
import { after } from "next/server";

/**
 * Feina que no ha de fer esperar qui ha fet la petició (consultar fonts climàtiques, tancar una trucada...).
 * A Vercel, `after` manté la funció viva fins que acaba; en un servidor normal s'executa igual en segon pla.
 */
export function later(task: () => Promise<unknown>) {
  const run = () => task().catch((e) => console.error("[segon pla]", e));
  try { after(run); } catch { void run(); } // fora d'una petició (tasques d'arrencada, proves)
}
