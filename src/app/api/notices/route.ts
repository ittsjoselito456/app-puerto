import { route } from "@/lib/api";
import { createNotice, noticeSchema } from "@/lib/events";
import { can } from "@/lib/domain";
export const GET = route({}, async ({ s, user }) =>
  s.notices.find(can(user.role, "gestiona") || user.role === "direccio" ? {} : { orgIds: user.orgId }).sort({ at: -1 }).limit(60).toArray());
export const POST = route({ perm: "comunica", body: noticeSchema }, ({ s, user, body }) => createNotice(s, user, body));