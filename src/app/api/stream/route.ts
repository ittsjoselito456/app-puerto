import { route } from "@/lib/api";
import { bus, type Change } from "@/lib/bus";

/** Canvis en directe. Només envia què ha canviat; les dades es tornen a demanar amb els permisos de cadascú. */
export const GET = route({}, async ({ req }) => {
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (t: string) => { try { ctrl.enqueue(enc.encode(t)); } catch { stop(); } };
      const onChange = (c: Change) => send(`data: ${JSON.stringify(c)}\n\n`);
      const beat = setInterval(() => send(": viu\n\n"), 25_000);
      stop = () => { clearInterval(beat); bus.off("change", onChange); };
      bus.on("change", onChange);
      req.signal.addEventListener("abort", () => { stop(); try { ctrl.close(); } catch { /* ja tancat */ } });
      send("retry: 3000\n\n");
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
});