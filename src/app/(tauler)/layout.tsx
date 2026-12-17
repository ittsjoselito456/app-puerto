import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app";
import { currentUser } from "@/lib/auth";
import { store } from "@/lib/db";

export const dynamic = "force-dynamic";
export default async function Layout({ children }: { children: ReactNode }) {
  if (!(await currentUser(await store()))) redirect("/entra");
  return <AppShell>{children}</AppShell>;
}