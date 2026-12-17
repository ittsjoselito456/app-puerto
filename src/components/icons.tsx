import {
  Bird, Building2, CircleHelp, CloudFog, CloudHail, CloudRain, Construction, Droplets, GlassWater, Ship, Thermometer, TrafficCone, TrainFront, TreeDeciduous, Trash2, Waves, WavesArrowUp, Wind, Zap,
  type LucideIcon,
} from "lucide-react";
import type { ImpactId, PhenomenonId } from "@/lib/domain";

export const IMPACT_ICON: Record<ImpactId, LucideIcon> = {
  inundacio: Droplets, arbre: TreeDeciduous, via: TrafficCone, ferrocarril: TrainFront, edifici: Building2, electric: Zap,
  mobiliari: Construction, moll: Ship, fauna: Bird, persones: GlassWater, contaminacio: Trash2, altres: CircleHelp,
};
export const PHENOMENON_ICON: Record<PhenomenonId, LucideIcon> = {
  vent: Wind, onatge: Waves, pluja: CloudRain, calamarsa: CloudHail, temperatura: Thermometer, nivell_mar: WavesArrowUp, corrents: Waves, boira: CloudFog,
};
export function ImpactIcon({ id, size = 18, className }: { id: ImpactId; size?: number; className?: string }) {
  const I = IMPACT_ICON[id] ?? CircleHelp;
  return <I size={size} className={className} aria-hidden />;
}
export function PhenomenonIcon({ id, size = 18, className }: { id: PhenomenonId; size?: number; className?: string }) {
  const I = PHENOMENON_ICON[id] ?? Wind;
  return <I size={size} className={className} aria-hidden />;
}
/** Marca: una ona que topa contra un dic. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#cf4517" />
      <path d="M4 21c3.2 0 3.6-9.5 10-9.5 4.300 0 5.600 3.600 4.100 6-1.200 1.900-4 1.500-4-.6" fill="none" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" />
      <path d="M4 25.500h24M24 9v16" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" />
    </svg>
  );
}