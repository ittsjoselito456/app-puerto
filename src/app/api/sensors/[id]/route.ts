import { route } from "@/lib/api";
import { patchSensor, sensorPatchSchema } from "@/lib/mare";
export const PATCH = route({ perm: "configura", body: sensorPatchSchema }, ({ s, user, params, body }) => patchSensor(s, user, params.id, body));
