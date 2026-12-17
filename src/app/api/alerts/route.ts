import { HttpError, route } from "@/lib/api";
import { alertsOverview } from "@/lib/mare";
export const GET = route({}, async ({ s, user }) => {
  if (user.role === "extern") throw new HttpError(403, "Les alertes dels sensors són per al personal del port");
  return alertsOverview(s);
});
