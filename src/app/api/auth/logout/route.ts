import { publicRoute } from "@/lib/api";
import { endSession } from "@/lib/auth";
export const POST = publicRoute({}, async ({ s }) => { await endSession(s); });