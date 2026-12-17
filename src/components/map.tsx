"use client";
import type * as L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { PORT_CENTER, type OpStatusId, type PriorityId, type StatusId } from "@/lib/domain";
import { cx } from "./ui";

export interface MapPin { id: string; lat: number; lon: number; priority: PriorityId; status: StatusId; title: string }
export interface MapZone { _id: string; name: string; lat: number; lon: number; status: OpStatusId }
interface Props {
  pins?: MapPin[]; zones?: MapZone[]; selected?: string | null; onPin?: (id: string) => void; onZone?: (id: string) => void;
  pick?: { lat: number; lon: number } | null; onPick?: (lat: number, lon: number) => void;
  center?: [number, number]; zoom?: number; className?: string; label: string;
}
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const ZCOLOR: Record<OpStatusId, string> = { operatiu: "#0a7f36", limitat: "#f2a600", aturat: "#c62828" };
const BOUNDS: [[number, number], [number, number]] = [[41.06, 1.17], [41.14, 1.3]];

/** Mapa del port. A sota hi ha un plànol propi: si falla internet, el mapa continua servint. */
export default function PortMap({ pins = [], zones = [], selected, onPin, onZone, pick, onPick, center, zoom = 14, className, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<{ L: typeof L; map: L.Map; pins: L.LayerGroup; zones: L.LayerGroup; marker?: L.Marker } | null>(null);
  const [ready, setReady] = useState(false);
  const clickable = !!onZone, pickable = !!onPick;
  const cb = useRef({ onPin, onZone, onPick }), tapped = useRef("");
  useEffect(() => { cb.current = { onPin, onZone, onPick }; });

  useEffect(() => {
    let dead = false, obs: MutationObserver | undefined, ro: ResizeObserver | undefined;
    (async () => {
      const mod = await import("leaflet");
      const Lf = (mod as unknown as { default?: typeof L }).default ?? mod;
      if (dead || !box.current) return;
      const map = Lf.map(box.current, { center: center ?? PORT_CENTER, zoom, minZoom: 12, maxZoom: 18, zoomSnap: 0.5, maxBounds: BOUNDS, maxBoundsViscosity: 0.8, scrollWheelZoom: false, zoomControl: false, attributionControl: true });
      map.attributionControl.setPrefix(false);
      Lf.control.zoom({ position: "bottomright", zoomInTitle: "Apropa", zoomOutTitle: "Allunya" }).addTo(map);
      map.on("click", (e) => { map.scrollWheelZoom.enable(); tapped.current = `${e.latlng.lat},${e.latlng.lng}`; cb.current.onPick?.(e.latlng.lat, e.latlng.lng); });
      map.on("mouseout", () => map.scrollWheelZoom.disable());
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(map);
      ref.current = { L: Lf, map, zones: Lf.layerGroup().addTo(map), pins: Lf.layerGroup().addTo(map) };
      setReady(true);
      ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(box.current);
      const base = map.createPane("base"); base.style.zIndex = "150"; // per sota de les imatges d'OpenStreetMap
      const gj = await fetch("/port.geojson").then((r) => r.json()).catch(() => null);
      if (dead || !gj) return;
      const style = () => ({ color: css("--muted"), weight: 1, fillColor: css("--land"), fillOpacity: 1 });
      const layer = Lf.geoJSON(gj, { pane: "base", interactive: false, style }).addTo(map);
      obs = new MutationObserver(() => layer.setStyle(style())); obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    })();
    return () => { dead = true; obs?.disconnect(); ro?.disconnect(); ref.current?.map.remove(); ref.current = null; };
    // El centre i el zoom només compten en obrir el mapa
  }, []);

  useEffect(() => {
    const m = ref.current; if (!m) return;
    m.zones.clearLayers();
    const quiet: L.Marker[] = [];
    for (const z of zones) {
      const off = z.status !== "operatiu";
      if (off) m.L.circle([z.lat, z.lon], { radius: 130, color: ZCOLOR[z.status], weight: 2, fillColor: ZCOLOR[z.status], fillOpacity: 0.22, interactive: false }).addTo(m.zones);
      const el = document.createElement("span"); el.className = `zlabel ${z.status}`;
      el.append(document.createElement("i"), z.name);
      const mk = m.L.marker([z.lat, z.lon], { icon: m.L.divIcon({ html: el, className: "", iconSize: [0, 0] }), keyboard: clickable, title: z.name, zIndexOffset: off ? -100 : -500, interactive: clickable });
      mk.on("click", () => cb.current.onZone?.(z._id));
      if (off) mk.addTo(m.zones); else quiet.push(mk);
    }
    // Les zones operatives només s'etiqueten de prop, per no tapar el que importa
    const show = () => { const near = m.map.getZoom() >= 16; for (const mk of quiet) if (near) mk.addTo(m.zones); else m.zones.removeLayer(mk); };
    show();
    m.map.on("zoomend", show);
    return () => { m.map.off("zoomend", show); };
  }, [zones, ready, clickable]);

  useEffect(() => {
    const m = ref.current; if (!m) return;
    m.pins.clearLayers();
    for (const p of pins) {
      const el = document.createElement("div"); const s = document.createElement("span");
      const done = p.status === "resolta" || p.status === "tancada";
      el.className = `pin ${done ? "done" : p.priority.toLowerCase()} ${p.status} ${p.id === selected ? "sel" : ""}`; s.textContent = done ? "✓" : p.priority.slice(1); el.append(s);
      m.L.marker([p.lat, p.lon], { icon: m.L.divIcon({ html: el, className: "", iconSize: [28, 28], iconAnchor: [14, 33] }), title: `${p.title} (${p.priority})`, alt: p.title, zIndexOffset: p.id === selected ? 900 : (5 - Number(p.priority.slice(1))) * 100 })
        .on("click", () => cb.current.onPin?.(p.id)).addTo(m.pins);
    }
  }, [pins, selected, ready]);

  // En obrir el mapa es veu tot el que està passant, sigui quina sigui la mida de la pantalla
  const fitted = useRef(!!center || pickable);
  useEffect(() => {
    const m = ref.current; if (!m || fitted.current) return;
    const pts = [...pins, ...zones.filter((z) => z.status !== "operatiu")].map((p) => [p.lat, p.lon] as [number, number]);
    if (!pts.length) return;
    fitted.current = true;
    m.map.fitBounds(pts, { paddingTopLeft: [60, 50], paddingBottomRight: [60, 45], maxZoom: 15, animate: false });
  }, [pins, zones, ready]);

  useEffect(() => {
    const m = ref.current; if (!m) return;
    m.marker?.remove(); m.marker = undefined;
    if (!pick) return;
    const el = document.createElement("div"); el.className = "pin p1"; const s = document.createElement("span"); s.textContent = "●"; el.append(s);
    m.marker = m.L.marker([pick.lat, pick.lon], { draggable: pickable, icon: m.L.divIcon({ html: el, className: "", iconSize: [28, 28], iconAnchor: [14, 33] }), zIndexOffset: 1000, alt: "Punt triat" }).addTo(m.map);
    m.marker.on("dragend", () => { const c = m.marker!.getLatLng(); tapped.current = `${c.lat},${c.lng}`; cb.current.onPick?.(c.lat, c.lng); });
    // Si el punt ve de la zona o del GPS, el mapa s'hi acosta. Si s'ha tocat el mapa, no es mou.
    if (tapped.current !== `${pick.lat},${pick.lon}`) m.map.setView([pick.lat, pick.lon], Math.max(m.map.getZoom(), 16));
  }, [pick, ready, pickable]);

  return <div ref={box} role="application" aria-label={label} className={cx("isolate z-0 min-h-64 w-full", className)} />;
}