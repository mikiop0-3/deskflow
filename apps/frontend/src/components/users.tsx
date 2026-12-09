"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, ApiError } from "@/lib/api";
import { roles, labels, type User } from "@/lib/types";
import { roleSchema } from "@/lib/schemas";
import { useSession } from "./providers";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Label } from "./ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import {
  EmptyState,
  ErrorState,
  Feedback,
  LoadingState,
  NativeSelect,
  PageHeading,
  Pagination,
  StateBadge,
} from "./shared";
function ChangeRole({
  user,
  close,
  saved,
}: {
  user: User;
  close: () => void;
  saved: () => void;
}) {
  const client = useQueryClient();
  const form = useForm<z.infer<typeof roleSchema>>({
    resolver: zodResolver(roleSchema),
    defaultValues: { role: user.role },
  });
  const change = useMutation({
    mutationFn: (data: z.infer<typeof roleSchema>) =>
      api.role(user.id, data.role),
    onSuccess: async () => {
      await Promise.all(
        ["users", "agents", "session"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
      saved();
      close();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !change.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change role for {user.name}</DialogTitle>
          <DialogDescription>
            Permissions update on their next request. Choose the access this
            person needs.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={form.handleSubmit((data) => change.mutate(data))}
        >
          <div>
            <Label htmlFor="user-role">Role</Label>
            <NativeSelect
              id="user-role"
              className="mt-2"
              {...form.register("role")}
            >
              {roles.map((role) => (
                <option key={role} value={role}>
                  {labels[role]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Feedback error={change.error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={change.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={change.isPending || !form.formState.isDirty}
            >
              {change.isPending ? "Saving…" : "Save role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function UsersView() {
  const session = useSession();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<User | null>(null);
  const [notice, setNotice] = useState("");
  const result = useQuery({
    queryKey: ["users", page],
    queryFn: () => api.users(page),
    enabled: session.data?.role === "ADMIN",
  });
  if (session.data?.role !== "ADMIN")
    return (
      <ErrorState
        error={new ApiError(403, "Only Admins can manage user roles.")}
      />
    );
  return (
    <>
      <PageHeading
        eyebrow="Administration"
        title="People & permissions"
        description="Manage access to your support workspace."
      />
      {notice && (
        <div className="mb-4">
          <Feedback success={notice} />
        </div>
      )}
      {result.isPending ? (
        <LoadingState label="Loading users" />
      ) : result.isError ? (
        <ErrorState error={result.error} retry={() => result.refetch()} />
      ) : (
        <>
          {!result.data.items.length ? (
            <EmptyState
              title="No users found"
              description="Registered accounts will appear here."
            />
          ) : (
            <Card className="gap-0 py-0 shadow-none">
              <ul className="divide-y">
                {result.data.items.map((user) => (
                  <li
                    key={user.id}
                    className="flex flex-wrap items-center gap-4 p-5"
                  >
                    <span
                      className="flex size-10 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700"
                      aria-hidden
                    >
                      {user.name.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {user.name}
                        {user.id === session.data?.id && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            (you)
                          </span>
                        )}
                      </p>
                      <p className="break-all text-sm text-muted-foreground">
                        {user.email}
                      </p>
                    </div>
                    <StateBadge value={user.role} />
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Change role for ${user.name}`}
                      onClick={() => {
                        setNotice("");
                        setEditing(user);
                      }}
                    >
                      Change role
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pagination {...result.data} label="users" onPage={setPage} />
        </>
      )}
      {editing && (
        <ChangeRole
          key={editing.id}
          user={editing}
          saved={() =>
            setNotice(
              "Role updated. Permissions take effect on the next request.",
            )
          }
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}
