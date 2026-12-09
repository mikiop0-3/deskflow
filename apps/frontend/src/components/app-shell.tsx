"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Plus,
  Ticket,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { isSupport, labels } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSession } from "./providers";
import { ErrorState, Feedback, LoadingState } from "./shared";
import { Button } from "./ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";

export function Brand() {
  return (
    <Link
      href="/tickets"
      className="inline-flex items-center gap-3 font-bold text-xl tracking-tight"
    >
      <span className="rounded-xl bg-indigo-600 p-2 text-white">
        <LifeBuoy className="size-5" />
      </span>
      DeskFlow
    </Link>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const client = useQueryClient();
  const pathname = usePathname();
  const [mobile, setMobile] = useState(false);
  const previousIdentity = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!session.data) return;
    const identity = `${session.data.id}:${session.data.role}`;
    if (previousIdentity.current && previousIdentity.current !== identity) {
      // Discard data fetched with the previous role before requesting it again.
      void client.resetQueries({
        predicate: (query) => query.queryKey[0] !== "session",
      });
    }
    previousIdentity.current = identity;
  }, [session.data, client]);
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      window.dispatchEvent(new Event("deskflow:signed-out"));
    },
  });
  const navigation = [
    { href: "/tickets", label: "Tickets", icon: Ticket },
    ...(isSupport(session.data?.role)
      ? [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }]
      : []),
    ...(session.data?.role === "ADMIN"
      ? [{ href: "/users", label: "Users", icon: Users }]
      : []),
  ];
  const sidebar = (
    <div className="flex h-full flex-col">
      <Brand />
      <p className="mb-3 mt-10 px-3 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
        Workspace
      </p>
      <nav aria-label="Main navigation" className="space-y-1">
        {navigation.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={() => setMobile(false)}
            aria-current={pathname.startsWith(href) ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50",
              pathname.startsWith(href) && "bg-indigo-50 text-indigo-700",
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto border-t pt-5">
        <p className="truncate text-sm font-semibold">{session.data?.name}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {session.data && labels[session.data.role]}
        </p>
        <Button
          variant="ghost"
          className="mt-4 w-full justify-start px-0 text-slate-600"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          <LogOut className="size-4" />
          {logout.isPending ? "Signing out…" : "Sign out"}
        </Button>
        <Feedback error={logout.error} />
      </div>
    </div>
  );
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r bg-white p-6 md:block">
        {sidebar}
      </aside>
      <div className="md:ml-60">
        <header className="flex h-20 items-center justify-between border-b bg-white/90 px-5 sm:px-9">
          <div className="md:hidden">
            <Sheet open={mobile} onOpenChange={setMobile}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Open navigation"
                >
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-6">
                <SheetHeader className="sr-only">
                  <SheetTitle>Navigation</SheetTitle>
                </SheetHeader>
                {sidebar}
              </SheetContent>
            </Sheet>
          </div>
          <p className="hidden text-sm text-muted-foreground md:block">
            A little support goes a long way.
          </p>
          <Button asChild size="sm">
            <Link href="/tickets/new">
              <Plus className="size-4" />
              New ticket
            </Link>
          </Button>
        </header>
        <main id="main" className="mx-auto max-w-7xl p-5 sm:p-9">
          {session.isPending ? (
            <LoadingState label="Loading your workspace" />
          ) : session.isError ? (
            <ErrorState error={session.error} retry={() => session.refetch()} />
          ) : (
            children
          )}
        </main>
      </div>
    </>
  );
}
