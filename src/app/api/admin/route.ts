import { route } from "@/lib/api";
export const GET = route({ perm: "configura" }, async ({ s }) => {
  const [users, keys, audit] = await Promise.all([
    s.users.find({}, { projection: { passwordHash: 0 } }).sort({ name: 1 }).toArray(),
    s.apiKeys.find({}, { projection: { hash: 0 } }).sort({ createdAt: -1 }).toArray(),
    s.audit.find().sort({ at: -1 }).limit(60).toArray(),
  ]);
  return { users, keys, audit, smtp: !!process.env.SMTP_HOST, webhook: !!process.env.AI_WEBHOOK_URL };
});