"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Circle,
  CircleCheck,
  CircleDashed,
  Clock3,
  UserRound,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { isSupport, labels, statuses } from "@/lib/types";
import { useSession } from "./providers";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { EmptyState, ErrorState, LoadingState, PageHeading } from "./shared";
export function DashboardView() {
  const session = useSession();
  const permitted = isSupport(session.data?.role);
  const result = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.dashboard,
    enabled: permitted,
    refetchInterval: 30000,
  });
  if (!permitted)
    return (
      <ErrorState
        error={
          new ApiError(403, "The dashboard is available to Agents and Admins.")
        }
      />
    );
  const icons = [CircleDashed, Clock3, CircleCheck, Circle];
  return (
    <>
      <PageHeading
        eyebrow="Team overview"
        title="Support dashboard"
        description="A live snapshot of your team’s support requests."
        action={
          <Button asChild variant="outline">
            <Link href="/tickets">
              View all tickets
              <ArrowUpRight className="size-4" />
            </Link>
          </Button>
        }
      />
      {result.isPending ? (
        <LoadingState label="Loading dashboard" />
      ) : result.isError ? (
        <ErrorState error={result.error} retry={() => result.refetch()} />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {statuses.map((status, i) => {
              const Icon = icons[i];
              return (
                <Link href={`/tickets?status=${status}`} key={status}>
                  <Card className="gap-5 p-6 shadow-none transition-colors hover:border-indigo-300">
                    <div className="flex justify-between">
                      <span className="text-sm font-medium text-slate-600">
                        {labels[status]}
                      </span>
                      <Icon className="size-5 text-indigo-500" />
                    </div>
                    <p className="text-4xl font-bold tracking-tight">
                      {result.data.byStatus[status]}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      View tickets
                      <ArrowUpRight className="size-3" />
                    </p>
                  </Card>
                </Link>
              );
            })}
          </div>
          <Card className="mt-6 flex-row flex-wrap items-center gap-5 p-6 shadow-none">
            <span className="rounded-xl bg-amber-50 p-3 text-amber-700">
              <UserRound />
            </span>
            <div className="flex-1">
              <h2 className="font-semibold">Waiting for an owner</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {result.data.unassigned} unassigned tickets across all statuses.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/tickets">Review tickets</Link>
            </Button>
          </Card>
          {Object.values(result.data.byStatus).every((v) => v === 0) && (
            <div className="mt-6">
              <EmptyState
                title="A fresh start"
                description="There are no tickets yet. Counts will update as requests arrive."
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
