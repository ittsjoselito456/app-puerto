import { route } from "@/lib/api";
import { alertAction, alertActionSchema } from "@/lib/mare";
/** El SAC vincula a mà una alerta amb un impacte o la descarta. */
export const POST = route({ perm: "gestiona", body: alertActionSchema }, ({ s, user, params, body }) => alertAction(s, user, params.id, body));
