"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Plus, SlidersHorizontal } from "lucide-react";
import { api } from "@/lib/api";
import { labels, statuses, priorities, dateTime, isSupport } from "@/lib/types";
import { useSession } from "./providers";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Card } from "./ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NativeSelect,
  PageHeading,
  Pagination,
  StateBadge,
} from "./shared";

export function TicketList() {
  const session = useSession();
  const search = useSearchParams();
  const router = useRouter();
  const status = search.get("status") ?? "";
  const priority = search.get("priority") ?? "";
  const sort = search.get("sort") ?? "desc";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const params = { status, priority, sort, page, pageSize: 10 };
  const result = useQuery({
    queryKey: ["tickets", params],
    queryFn: () => api.tickets(params),
  });
  const change = (values: Record<string, string>) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(values))
      value ? next.set(key, value) : next.delete(key);
    router.push(`/tickets?${next}`);
  };
  return (
    <>
      <PageHeading
        eyebrow="Support workspace"
        title={isSupport(session.data?.role) ? "All tickets" : "My tickets"}
        description="Track requests, follow the conversation, and keep work moving."
        action={
          <Button asChild>
            <Link href="/tickets/new">
              <Plus className="size-4" />
              Create ticket
            </Link>
          </Button>
        }
      />
      <Card className="mb-6 flex flex-row flex-wrap items-end gap-4 p-5 shadow-none">
        <SlidersHorizontal className="mb-3 hidden size-4 text-slate-400 sm:block" />
        <div className="min-w-36 flex-1">
          <Label htmlFor="status-filter">Status</Label>
          <NativeSelect
            id="status-filter"
            className="mt-2"
            value={status}
            onChange={(e) => change({ status: e.target.value, page: "1" })}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-36 flex-1">
          <Label htmlFor="priority-filter">Priority</Label>
          <NativeSelect
            id="priority-filter"
            className="mt-2"
            value={priority}
            onChange={(e) => change({ priority: e.target.value, page: "1" })}
          >
            <option value="">All priorities</option>
            {priorities.map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-36 flex-1">
          <Label htmlFor="sort">Created date</Label>
          <NativeSelect
            id="sort"
            className="mt-2"
            value={sort}
            onChange={(e) => change({ sort: e.target.value, page: "1" })}
          >
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </NativeSelect>
        </div>
        {(status || priority) && (
          <Button variant="ghost" onClick={() => router.push("/tickets")}>
            Clear filters
          </Button>
        )}
      </Card>
      {result.isPending ? (
        <LoadingState label="Loading tickets" />
      ) : result.isError ? (
        <ErrorState error={result.error} retry={() => result.refetch()} />
      ) : (
        <>
          {!result.data.items.length ? (
            <EmptyState
              title="No tickets found"
              description={
                status || priority
                  ? "Try changing your filters to find a request."
                  : "Your support requests will appear here. Create a ticket when you need a hand."
              }
              action={
                <Button asChild variant="outline">
                  <Link href="/tickets/new">Create your first ticket</Link>
                </Button>
              }
            />
          ) : (
            <Card className="gap-0 overflow-hidden py-0 shadow-none">
              <div className="hidden grid-cols-[minmax(0,1fr)_130px_100px_160px] gap-4 border-b bg-slate-50 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500 lg:grid">
                <span>Ticket</span>
                <span>Status</span>
                <span>Priority</span>
                <span>Created</span>
              </div>
              <ul className="divide-y">
                {result.data.items.map((ticket) => (
                  <li key={ticket.id}>
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="grid gap-3 px-5 py-5 transition-colors hover:bg-indigo-50/40 lg:grid-cols-[minmax(0,1fr)_130px_100px_160px] lg:items-center lg:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-semibold">
                          <span className="truncate">{ticket.title}</span>
                          <ArrowUpRight className="size-4 shrink-0 text-slate-400" />
                        </p>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          #{ticket.id.slice(0, 8)} · {ticket.category.name} ·{" "}
                          {ticket.assignee?.name ?? "Unassigned"}
                        </p>
                      </div>
                      <div>
                        <StateBadge value={ticket.status} />
                      </div>
                      <div>
                        <StateBadge value={ticket.priority} />
                      </div>
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={ticket.createdAt}
                      >
                        {dateTime(ticket.createdAt)}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pagination
            {...result.data}
            label="tickets"
            onPage={(page) => change({ page: String(page) })}
          />
        </>
      )}
    </>
  );
}
