import { overview } from "@/lib/analytics";
import { route } from "@/lib/api";
export const GET = route({}, ({ s, user }) => overview(s, user));