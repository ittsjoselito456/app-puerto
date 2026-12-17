import { HttpError, route } from "@/lib/api";
import { createSensor, sensorSchema } from "@/lib/mare";
export const GET = route({}, async ({ s, user }) => {
  if (user.role === "extern") throw new HttpError(403, "Només per al personal del port");
  return s.sensors.find().sort({ zoneId: 1, name: 1 }).toArray();
});
export const POST = route({ perm: "configura", body: sensorSchema }, ({ s, user, body }) => createSensor(s, user, body));
