import { analytics } from "@/lib/analytics";
import { HttpError, route } from "@/lib/api";
export const GET = route({}, async ({ s, user, query }) => {
  if (user.role === "extern") throw new HttpError(403, "L'anàlisi és només per al personal del port");
  const y = Number(query.get("year")) || new Date().getFullYear();
  return analytics(s, Math.min(2100, Math.max(2000, y)));
});