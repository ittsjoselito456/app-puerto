import { agentRoute } from "@/lib/api";
import { rosmimanSchema, syncRosmiman } from "@/lib/rosmiman";

/** Estat de les ordres a ROSMIMAN, per a un connector directe. Mateix efecte que importar el CSV. */
export const POST = agentRoute({ body: rosmimanSchema }, ({ s, body, key }) => syncRosmiman(s, `ROSMIMAN (${key.name})`, body.ordres));
