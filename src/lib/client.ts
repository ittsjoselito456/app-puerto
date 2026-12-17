"use client";
import useSWR from "swr";

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }

export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown; form?: FormData }): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      method: init?.method ?? (init?.body !== undefined || init?.form ? "POST" : "GET"),
      headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.form ?? (init?.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
  } catch { throw new ApiError("No hi ha connexió. Comprova la xarxa i torna-ho a provar.", 0); }
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && !location.pathname.startsWith("/entra") && !path.startsWith("/api/auth")) location.href = "/entra";
    throw new ApiError(data?.error ?? "Alguna cosa no ha anat bé", r.status);
  }
  return data as T;
}
let every = 30_000;
/** Sense canal en directe (Vercel), les pantalles es refresquen més sovint. */
export const setRefresh = (ms: number) => { every = ms; };
/** Dades amb refresc automàtic: per SSE a l'instant i, per si de cas, cada 30 s (o més sovint si no hi ha SSE). */
export const useApi = <T,>(path: string | null, refreshInterval?: number) => useSWR<T, ApiError>(path, (p: string) => api<T>(p), { refreshInterval: refreshInterval ?? every, keepPreviousData: true, errorRetryInterval: 4000 });

/** Redueix la foto abans d'enviar-la. De passada elimina les metadades (ubicació, model de mòbil...). */
export async function shrink(file: File, max = 1600): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}