"use client";
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, Clock3, MessageSquare, Send } from "lucide-react";
import { api } from "@/lib/api";
import { commentSchema, updateSchema } from "@/lib/schemas";
import {
  dateTime,
  isSupport,
  labels,
  nextStatus,
  priorities,
  type Ticket,
} from "@/lib/types";
import { useSession } from "./providers";
import { TicketAttachments } from "./ticket-attachments";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  EmptyState,
  ErrorState,
  Feedback,
  FieldError,
  LoadingState,
  NativeSelect,
  PageHeading,
  Pagination,
  StateBadge,
} from "./shared";

function TicketControls({
  ticket,
  saved,
}: {
  ticket: Ticket;
  saved: () => void;
}) {
  const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
  const client = useQueryClient();
  const form = useForm<z.infer<typeof updateSchema>>({
    resolver: zodResolver(updateSchema),
    defaultValues: {
      assigneeId: ticket.assigneeId ?? "",
      priority: ticket.priority,
      status: ticket.status,
    },
  });
  const update = useMutation({
    mutationFn: (data: z.infer<typeof updateSchema>) =>
      api.updateTicket(ticket.id, {
        ...(data.assigneeId !== (ticket.assigneeId ?? "")
          ? { assigneeId: data.assigneeId || null }
          : {}),
        ...(data.status !== ticket.status ? { status: data.status } : {}),
        ...(data.priority !== ticket.priority
          ? { priority: data.priority }
          : {}),
      }),
    onSuccess: async (updated) => {
      saved();
      form.reset({
        assigneeId: updated.assigneeId ?? "",
        priority: updated.priority,
        status: updated.status,
      });
      await Promise.all(
        ["ticket", "tickets", "history", "dashboard"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  return (
    <Card className="gap-4 p-5 shadow-none">
      <h2 className="font-semibold">Manage ticket</h2>
      <p className="text-xs text-muted-foreground">
        Assignment changes notify the Agent by email.
      </p>
      {agents.isPending ? (
        <LoadingState label="Loading agents" />
      ) : agents.isError ? (
        <ErrorState error={agents.error} retry={() => agents.refetch()} />
      ) : (
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((data) => update.mutate(data))}
        >
          <div>
            <Label htmlFor="assignee">Assignee</Label>
            <NativeSelect
              id="assignee"
              className="mt-2"
              {...form.register("assigneeId")}
            >
              <option value="">Unassigned</option>
              {ticket.assignee &&
                !agents.data.some((a) => a.id === ticket.assigneeId) && (
                  <option value={ticket.assignee.id}>
                    {ticket.assignee.name} (no longer an Agent)
                  </option>
                )}
              {agents.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
            {!agents.data.length && (
              <p className="mt-2 text-xs text-muted-foreground">
                No eligible Agents are available.
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="ticket-status">Status</Label>
            <NativeSelect
              id="ticket-status"
              className="mt-2"
              {...form.register("status")}
            >
              <option value={ticket.status}>{labels[ticket.status]}</option>
              {nextStatus[ticket.status] && (
                <option value={nextStatus[ticket.status]}>
                  {labels[nextStatus[ticket.status]!]}
                </option>
              )}
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="ticket-priority">Priority</Label>
            <NativeSelect
              id="ticket-priority"
              className="mt-2"
              {...form.register("priority")}
            >
              {priorities.map((p) => (
                <option key={p} value={p}>
                  {labels[p]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Feedback
            error={update.error}
            success={update.isSuccess ? "Changes saved." : undefined}
          />
          <Button
            className="w-full"
            type="submit"
            disabled={update.isPending || !form.formState.isDirty}
          >
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </form>
      )}
    </Card>
  );
}
export function TicketDetail({ id }: { id: string }) {
  const session = useSession();
  const search = useSearchParams();
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  const [commentPage, setCommentPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const ticket = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => api.ticket(id),
  });
  const comments = useQuery({
    queryKey: ["comments", id, commentPage],
    queryFn: () => api.comments(id, commentPage),
    enabled: !!ticket.data && !ticket.isError,
  });
  const history = useQuery({
    queryKey: ["history", id, historyPage],
    queryFn: () => api.history(id, historyPage),
    enabled: !!ticket.data && !ticket.isError,
  });
  const form = useForm<z.infer<typeof commentSchema>>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: "" },
  });
  const comment = useMutation({
    mutationFn: (data: z.infer<typeof commentSchema>) =>
      api.comment(id, data.body),
    onSuccess: async () => {
      form.reset();
      setCommentPage(Math.ceil(((comments.data?.total ?? 0) + 1) / 10));
      await client.invalidateQueries({ queryKey: ["comments", id] });
    },
  });
  if (ticket.isPending) return <LoadingState label="Loading ticket" />;
  if (ticket.isError)
    return <ErrorState error={ticket.error} retry={() => ticket.refetch()} />;
  const data = ticket.data;
  return (
    <>
      <Link
        href="/tickets"
        className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-indigo-600"
      >
        <ArrowLeft className="size-4" />
        Back to tickets
      </Link>
      <PageHeading
        eyebrow={`Ticket #${id.slice(0, 8)}`}
        title={data.title}
        description={`Created ${dateTime(data.createdAt)} by ${data.createdBy.name}`}
      />
      {notice && (
        <div className="mb-6">
          <Feedback success={notice} />
        </div>
      )}
      {search.has("created") && (
        <div className="mb-6">
          <Feedback success="Ticket created. Your support team can now review it." />
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <Card className="gap-5 p-6 shadow-none">
            <div className="flex gap-2">
              <StateBadge value={data.status} />
              <StateBadge value={data.priority} />
            </div>
            <h2 className="font-semibold">Description</h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">
              {data.description}
            </p>
          </Card>
          <TicketAttachments key={id} ticketId={id} />
          <Card className="p-6 shadow-none">
            <h2 className="flex items-center gap-2 font-semibold">
              <MessageSquare className="size-4 text-indigo-600" />
              Conversation
            </h2>
            {comments.isPending ? (
              <LoadingState label="Loading comments" />
            ) : comments.isError ? (
              <ErrorState
                error={comments.error}
                retry={() => comments.refetch()}
              />
            ) : (
              <>
                {!comments.data.items.length ? (
                  <p className="rounded-lg bg-slate-50 p-5 text-sm text-muted-foreground">
                    No comments yet. Start the conversation below.
                  </p>
                ) : (
                  <ol className="space-y-6">
                    {comments.data.items.map((c) => (
                      <li key={c.id} className="flex gap-3">
                        <span
                          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700"
                          aria-hidden
                        >
                          {c.author.name.slice(0, 1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            <p className="text-sm font-semibold">
                              {c.author.name}
                            </p>
                            <time
                              className="text-xs text-muted-foreground"
                              dateTime={c.createdAt}
                            >
                              {dateTime(c.createdAt)}
                            </time>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                            {c.body}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                {comments.data.totalPages > 1 && (
                  <Pagination
                    {...comments.data}
                    label="comments"
                    onPage={setCommentPage}
                  />
                )}
              </>
            )}
            <form
              className="space-y-3 border-t pt-5"
              onSubmit={form.handleSubmit((data) => comment.mutate(data))}
              noValidate
            >
              <Label htmlFor="comment">Add a comment</Label>
              <Textarea
                id="comment"
                placeholder="Share an update or ask a question…"
                rows={3}
                {...form.register("body")}
                aria-invalid={!!form.formState.errors.body}
                aria-describedby="comment-error"
              />
              <FieldError
                id="comment-error"
                message={form.formState.errors.body?.message}
              />
              <Feedback
                error={comment.error}
                success={comment.isSuccess ? "Comment added." : undefined}
              />
              <div className="flex justify-end">
                <Button type="submit" disabled={comment.isPending}>
                  <Send className="size-4" />
                  {comment.isPending ? "Posting…" : "Post comment"}
                </Button>
              </div>
            </form>
          </Card>
          <Card className="p-6 shadow-none">
            <h2 className="flex items-center gap-2 font-semibold">
              <Clock3 className="size-4 text-indigo-600" />
              Ticket history
            </h2>
            {history.isPending ? (
              <LoadingState label="Loading history" />
            ) : history.isError ? (
              <ErrorState
                error={history.error}
                retry={() => history.refetch()}
              />
            ) : (
              <>
                {!history.data.items.length ? (
                  <p className="text-sm text-muted-foreground">
                    No changes recorded yet.
                  </p>
                ) : (
                  <ol className="ml-2 space-y-6 border-l pl-6">
                    {history.data.items.map((h) => (
                      <li key={h.id} className="relative">
                        <span className="absolute -left-[29px] top-1 size-2.5 rounded-full border-2 border-white bg-indigo-400" />
                        <p className="text-sm">
                          <strong>{h.actor.name}</strong>{" "}
                          {h.field === "status" ? (
                            <>
                              changed status from{" "}
                              {labels[h.oldValue ?? ""] ?? h.oldValue} to{" "}
                              <strong>
                                {labels[h.newValue ?? ""] ?? h.newValue}
                              </strong>
                            </>
                          ) : h.newValue ? (
                            <>
                              assigned the ticket to{" "}
                              <strong>
                                {h.newValue === data.assigneeId
                                  ? data.assignee?.name
                                  : `Agent ${h.newValue.slice(0, 8)}`}
                              </strong>
                            </>
                          ) : (
                            "unassigned the ticket"
                          )}
                        </p>
                        <p className="mt-1 break-all text-xs text-muted-foreground">
                          {h.field === "assigneeId" &&
                            `${h.oldValue ?? "Unassigned"} → ${h.newValue ?? "Unassigned"} · `}
                          {dateTime(h.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
                {history.data.totalPages > 1 && (
                  <Pagination
                    {...history.data}
                    label="history"
                    onPage={setHistoryPage}
                  />
                )}
              </>
            )}
          </Card>
        </div>
        <aside className="space-y-6">
          <Card className="gap-5 p-5 shadow-none">
            <h2 className="font-semibold">Ticket details</h2>
            <dl className="space-y-4 text-sm">
              {[
                ["Category", data.category.name],
                ["Created by", data.createdBy.name],
                ["Assigned to", data.assignee?.name ?? "Unassigned"],
                ["Updated", dateTime(data.updatedAt)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="mb-1 text-xs text-muted-foreground">
                    {label}
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <div>
                <dt className="mb-1 text-xs text-muted-foreground">
                  Ticket ID
                </dt>
                <dd className="break-all text-xs">{data.id}</dd>
              </div>
            </dl>
          </Card>
          {isSupport(session.data?.role) && (
            <TicketControls
              key={data.updatedAt}
              ticket={data}
              saved={() => setNotice("Ticket updated successfully.")}
            />
          )}
        </aside>
      </div>
    </>
  );
}
