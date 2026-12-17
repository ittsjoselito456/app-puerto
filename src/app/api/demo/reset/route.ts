import { HttpError, audit, route } from "@/lib/api";
import { publish } from "@/lib/bus";
import { clearDemo, seedDemo } from "@/lib/seed";
export const POST = route({ perm: "configura" }, async ({ s, user }) => {
  if (process.env.DEMO_MODE !== "true") throw new HttpError(404, "El mode demostració està desactivat");
  await clearDemo(s);
  await seedDemo(s);
  await audit(s, user, "demostracio.reinicia", "demo");
  publish({ topic: "incidencies" });
});