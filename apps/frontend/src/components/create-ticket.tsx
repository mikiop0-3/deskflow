"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api } from "@/lib/api";
import { ticketSchema } from "@/lib/schemas";
import { priorities, labels } from "@/lib/types";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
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
} from "./shared";
export function CreateTicket() {
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: api.categories,
  });
  const router = useRouter();
  const client = useQueryClient();
  const form = useForm<z.infer<typeof ticketSchema>>({
    resolver: zodResolver(ticketSchema),
    defaultValues: {
      title: "",
      description: "",
      categoryId: "",
      priority: "MEDIUM",
    },
  });
  const create = useMutation({
    mutationFn: api.createTicket,
    onSuccess: async (ticket) => {
      await client.invalidateQueries({ queryKey: ["tickets"] });
      await client.invalidateQueries({ queryKey: ["dashboard"] });
      router.push(`/tickets/${ticket.id}?created=1`);
    },
  });
  return (
    <>
      <PageHeading
        eyebrow="We're here to help"
        title="Create a ticket"
        description="Tell us what’s happening. A clear description helps our team resolve your issue faster."
      />
      {categories.isPending ? (
        <LoadingState label="Loading categories" />
      ) : categories.isError ? (
        <ErrorState
          error={categories.error}
          retry={() => categories.refetch()}
        />
      ) : !categories.data.length ? (
        <EmptyState
          title="No categories available"
          description="Please contact your administrator before creating a ticket."
        />
      ) : (
        <Card className="max-w-3xl p-6 shadow-none sm:p-8">
          <form
            className="space-y-6"
            onSubmit={form.handleSubmit((data) => create.mutate(data))}
            noValidate
          >
            <div>
              <Label htmlFor="title">Ticket title</Label>
              <Input
                id="title"
                placeholder="e.g. Unable to connect to the office VPN"
                className="mt-2"
                {...form.register("title")}
                aria-invalid={!!form.formState.errors.title}
                aria-describedby="title-error"
              />
              <FieldError
                id="title-error"
                message={form.formState.errors.title?.message}
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="category">Category</Label>
                <NativeSelect
                  id="category"
                  className="mt-2"
                  {...form.register("categoryId")}
                  aria-invalid={!!form.formState.errors.categoryId}
                  aria-describedby="category-error"
                >
                  <option value="">Choose a category</option>
                  {categories.data.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError
                  id="category-error"
                  message={form.formState.errors.categoryId?.message}
                />
              </div>
              <div>
                <Label htmlFor="priority">Priority</Label>
                <NativeSelect
                  id="priority"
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
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                rows={7}
                className="mt-2"
                placeholder="What were you trying to do? What happened? Include any useful details."
                {...form.register("description")}
                aria-invalid={!!form.formState.errors.description}
                aria-describedby="description-error"
              />
              <FieldError
                id="description-error"
                message={form.formState.errors.description?.message}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Please leave out passwords and other sensitive information.
              </p>
            </div>
            <Feedback error={create.error} />
            <div className="flex justify-end gap-3 border-t pt-5">
              <Button asChild variant="outline">
                <Link href="/tickets">Cancel</Link>
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Submit ticket"}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </>
  );
}
