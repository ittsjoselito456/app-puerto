import { z } from "zod";
import { HttpError, audit, publicRoute } from "@/lib/api";
import { startSession, verifyPassword } from "@/lib/auth";

const DUMMY = "00000000000000000000000000000000:" + "0".repeat(128);
export const POST = publicRoute(
  { limit: 10, body: z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }) },
  async ({ s, body }) => {
    const user = await s.users.findOne({ email: body.email, active: true });
    // Es comprova sempre una contrasenya perquè el temps de resposta no delati si el correu existeix
    const ok = await verifyPassword(body.password, user?.passwordHash ?? DUMMY);
    if (!user || !ok) throw new HttpError(401, "El correu o la contrasenya no són correctes");
    await startSession(s, user._id);
    await audit(s, user, "sessio.entra", user._id);
  },
);