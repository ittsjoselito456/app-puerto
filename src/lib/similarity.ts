/**
 * Similitud de text entre dos avisos (pas 2 del pare). Sense IA: trigrames de caràcters i cosinus,
 * després de treure accents, signes i paraules buides en català, castellà i anglès.
 * Tolera reenviaments («RV:», «Fwd:»), majúscules i petits canvis d'ordre o de redacció.
 */
const STOP = new Set(`
a al als amb an and are as at aquest aquesta aquests aquestes aqui alla be bon bona com con da de del dels des desde dia diu e el ella els en entre es esta este esto et fa fins for fw fwd ha han hay he hi ho i in is it ja la las le les li lo los mas mes molt mucho muy no o on or os per pero perque por que qui re rv se ser si sobre son su sus te the this to tot tots tambe tambien un una uno unos unes uns va y ya
gracies gracias hola thanks salutacions saludos
`.split(/\s+/).filter(Boolean));

export function tokens(t: string): string[] {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ")
    .split(" ").filter((w) => w.length > 1 && !STOP.has(w));
}

function trigrams(words: string[]) {
  const v = new Map<string, number>();
  for (const w of words) {
    const p = ` ${w} `;
    for (let i = 0; i + 3 <= p.length; i++) { const g = p.slice(i, i + 3); v.set(g, (v.get(g) ?? 0) + 1); }
  }
  return v;
}

/** 0 (res a veure) a 1 (el mateix text). `null` si algun dels dos no té prou text per comparar. */
export function textSimilarity(a: string, b: string): number | null {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return null;
  const va = trigrams(ta), vb = trigrams(tb);
  let dot = 0, na = 0, nb = 0;
  for (const [g, x] of va) { na += x * x; const y = vb.get(g); if (y) dot += x * y; }
  for (const y of vb.values()) nb += y * y;
  return Math.round((dot / Math.sqrt(na * nb)) * 1000) / 1000;
}

/** El text que es compara: el que ha escrit algú, no el títol automàtic «Tipus · Zona». */
export function comparableText(x: { title?: string; description?: string; place?: string }, autoTitle?: string) {
  const title = x.title && x.title !== autoTitle ? x.title : "";
  return [title, x.description ?? "", x.place ?? ""].filter(Boolean).join(". ");
}
