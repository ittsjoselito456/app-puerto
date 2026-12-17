import { z } from "zod";
import { HttpError, publicRoute } from "@/lib/api";
import { startSession } from "@/lib/auth";

const on = () => process.env.DEMO_MODE === "true";
/** Accés amb un clic, només amb DEMO_MODE=true. */
export const GET = publicRoute({}, async ({ s }) => ({
  demo: on(),
  users: on() ? await s.users.find({ demo: true, active: true }, { projection: { name: 1, role: 1, email: 1 } }).toArray() : [],
}));
export const POST = publicRoute({ limit: 30, body: z.object({ email: z.string().max(200) }) }, async ({ s, body }) => {
  if (!on()) throw new HttpError(404, "El mode demostració està desactivat");
  const user = await s.users.findOne({ email: body.email, demo: true, active: true });
  if (!user) throw new HttpError(404, "Perfil no trobat");
  await startSession(s, user._id);
});