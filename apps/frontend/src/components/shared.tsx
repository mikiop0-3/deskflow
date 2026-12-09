"use client";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { AlertCircle, Inbox } from "lucide-react";
import { ApiError } from "@/lib/api";
import { labels } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-indigo-600">
            {eyebrow}
          </p>
        )}
        <h1 className="break-words text-3xl font-bold tracking-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-4 py-6">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const status = error instanceof ApiError ? error.status : 0;
  const title =
    status === 404
      ? "Ticket not found"
      : status === 403
        ? "Access restricted"
        : "Something went wrong";
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900"
    >
      <AlertCircle className="mb-3 size-5" />
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-2 text-sm">
        {status === 404
          ? "This ticket does not exist or you do not have access to it."
          : error instanceof Error
            ? error.message
            : "Please try again."}
      </p>
      {retry && ![403, 404].includes(status) && (
        <Button variant="outline" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-white px-6 py-14 text-center">
      <Inbox className="mb-4 size-9 text-slate-400" />
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-5 mt-2 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      {action}
    </div>
  );
}
export function Feedback({
  error,
  success,
}: {
  error?: unknown;
  success?: string;
}) {
  return error ? (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
      {error instanceof Error ? error.message : "Request failed."}
    </p>
  ) : success ? (
    <p
      role="status"
      className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
    >
      {success}
    </p>
  ) : null;
}
export function FieldError({ message, id }: { message?: string; id: string }) {
  return message ? (
    <p id={id} className="mt-1 text-sm text-red-700" role="alert">
      {message}
    </p>
  ) : null;
}
export function NativeSelect({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "h-10 w-full rounded-md border border-input bg-white px-3 text-sm disabled:opacity-50",
        className,
      )}
    />
  );
}
const badgeClasses: Record<string, string> = {
  OPEN: "bg-blue-50 text-blue-700 border-blue-100",
  IN_PROGRESS: "bg-amber-50 text-amber-800 border-amber-100",
  RESOLVED: "bg-emerald-50 text-emerald-700 border-emerald-100",
  CLOSED: "bg-slate-100 text-slate-600",
  LOW: "bg-slate-50 text-slate-600",
  MEDIUM: "bg-indigo-50 text-indigo-700",
  HIGH: "bg-orange-50 text-orange-800",
  URGENT: "bg-red-50 text-red-700",
};
export function StateBadge({ value }: { value: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", badgeClasses[value])}>
      {labels[value] ?? value}
    </Badge>
  );
}
export function Pagination({
  page,
  totalPages,
  total,
  onPage,
  label = "results",
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (page: number) => void;
  label?: string;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-muted-foreground">
        {total} {label} · Page {page} of {Math.max(1, totalPages)}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label={`Previous ${label} page`}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          aria-label={`Next ${label} page`}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
