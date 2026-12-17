/** Lectura de CSV i de l'estat de les ordres que torna ROSMIMAN. Funcions pures. */
import type { OrderStatusId } from "./domain.ts";
import { parseNumber } from "./format.ts";

/** CSV amb cometes, separador «;» o «,» (es detecta a la capçalera) i BOM opcional. */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toUpperCase());
  return body.map((r) => Object.fromEntries(keys.map((k, j) => [k, (r[j] ?? "").trim().replace(/^'(?=[=+\-@])/, "")])));
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, " ").trim();
const STATUS: [RegExp, OrderStatusId][] = [
  [/^(feta|fet|tancad[ao]|cerrad[ao]|finalitzad[ao]|finalizad[ao]|terminad[ao]|resolt[a]?|resuelt[ao]|closed|done|completed?)$/, "feta"],
  [/^(cancel+ad[ao]|cancel l?ad[ao]|anul l?ad[ao]|anulad[ao]|cancel+ed|baixa|baja)$/, "cancellada"],
  [/^(en curs|en curso|en proces|en proceso|iniciad[ao]|in progress|en execucio|en ejecucion)$/, "en_curs"],
  [/^(pendent|pendiente|obert[a]?|abiert[ao]|nova|nueva|open|new)$/, "pendent"],
];
/** Estat de ROSMIMAN (en català, castellà o anglès) a estat d'Embat. */
export function orderStatusFrom(s: string): OrderStatusId | null {
  const p = plain(s).replace(/_/g, " ");
  return STATUS.find(([re]) => re.test(p))?.[1] ?? null;
}

/** Imports i hores escrits a l'espanyola («1.200,50») o a l'anglesa («1200.5»). */
export function numberFrom(s: string | undefined): number | null {
  const n = parseNumber((s ?? "").replace(/\s|€|h/gi, ""));
  return n != null && Number.isFinite(n) && n >= 0 ? n : null;
}
