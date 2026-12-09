import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieName } from "@/lib/server/proxy";
import { AppShell } from "@/components/app-shell";
export default async function DeskLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await cookies()).get(cookieName())?.value) redirect("/login");
  return <AppShell>{children}</AppShell>;
}
