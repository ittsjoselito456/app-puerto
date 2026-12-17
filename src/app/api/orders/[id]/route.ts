import { route } from "@/lib/api";
import { orderPatchSchema, patchOrder } from "@/lib/incidents";
export const PATCH = route({ perm: "actualitza", body: orderPatchSchema }, ({ s, user, params, body }) => patchOrder(s, user, params.id, body));