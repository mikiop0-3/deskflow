"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, CheckCircle2, LifeBuoy } from "lucide-react";
import { api } from "@/lib/api";
import { loginSchema, registerSchema } from "@/lib/schemas";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Feedback, FieldError } from "./shared";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register";
  const router = useRouter();
  const search = useSearchParams();
  const client = useQueryClient();
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(
      registering ? registerSchema : loginSchema.extend({ name: z.string() }),
    ),
    defaultValues: { name: "", email: "", password: "" },
  });
  const mutation = useMutation({
    mutationFn: async (data: z.infer<typeof registerSchema>) => {
      if (registering) await api.register(data);
      else await api.login({ email: data.email, password: data.password });
    },
    onSuccess: () => {
      form.reset();
      client.clear();
      router.replace(registering ? "/login?registered=1" : "/tickets");
      router.refresh();
    },
  });
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-indigo-950 p-14 text-white lg:flex">
        <div className="flex items-center gap-3 text-2xl font-bold">
          <LifeBuoy className="size-8" />
          DeskFlow
        </div>
        <div className="max-w-lg">
          <p className="mb-6 text-xs font-semibold uppercase tracking-[.2em] text-indigo-300">
            Your everyday support workspace
          </p>
          <h1 className="text-5xl font-semibold leading-tight tracking-tight">
            Good work starts with great support.
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-indigo-200">
            Get help, keep the conversation moving, and see every issue through
            to resolution.
          </p>
          <div className="mt-10 space-y-4 text-sm text-indigo-100">
            {[
              "One place for every IT request",
              "Clear ownership and progress",
              "A shared history of every update",
            ].map((text) => (
              <p key={text} className="flex gap-3">
                <CheckCircle2 className="size-5 text-indigo-300" />
                {text}
              </p>
            ))}
          </div>
        </div>
        <p className="text-xs text-indigo-300">IT support, connected.</p>
      </div>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2 text-xl font-bold lg:hidden">
            <LifeBuoy className="text-indigo-600" />
            DeskFlow
          </div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-indigo-600">
            {registering ? "Get started" : "Welcome back"}
          </p>
          <h1 className="text-3xl font-bold tracking-tight">
            {registering ? "Create your account" : "Sign in to DeskFlow"}
          </h1>
          <p className="mb-8 mt-3 text-sm text-muted-foreground">
            {registering
              ? "Create an employee account to request IT support."
              : "Pick up where you left off."}
          </p>
          <form
            className="space-y-5"
            onSubmit={form.handleSubmit((data) => mutation.mutate(data))}
            noValidate
          >
            {registering && (
              <div>
                <Label htmlFor="name">Full name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  className="mt-2"
                  {...form.register("name")}
                  aria-invalid={!!form.formState.errors.name}
                  aria-describedby="name-error"
                />
                <FieldError
                  id="name-error"
                  message={form.formState.errors.name?.message}
                />
              </div>
            )}
            <div>
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                className="mt-2"
                {...form.register("email")}
                aria-invalid={!!form.formState.errors.email}
                aria-describedby="email-error"
              />
              <FieldError
                id="email-error"
                message={form.formState.errors.email?.message}
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={registering ? "new-password" : "current-password"}
                className="mt-2"
                {...form.register("password")}
                aria-invalid={!!form.formState.errors.password}
                aria-describedby={
                  registering ? "password-error password-hint" : "password-error"
                }
              />
              <FieldError
                id="password-error"
                message={form.formState.errors.password?.message}
              />
              {registering && (
                <p
                  id="password-hint"
                  className="mt-2 text-xs text-muted-foreground"
                >
                  Use at least 6 characters with an uppercase letter, a number
                  and a symbol. Maximum 72 UTF-8 bytes.
                </p>
              )}
            </div>
            <Feedback
              error={mutation.error}
              success={
                !registering && search.has("registered")
                  ? "Account created. Sign in to get started."
                  : undefined
              }
            />
            {!registering && search.has("expired") && (
              <p role="status" className="text-sm text-amber-800">
                Your session ended. Please sign in again.
              </p>
            )}
            <Button
              className="h-11 w-full"
              type="submit"
              disabled={mutation.isPending}
            >
              {mutation.isPending
                ? "Please wait…"
                : registering
                  ? "Create account"
                  : "Sign in"}
              <ArrowRight className="size-4" />
            </Button>
          </form>
          <p className="mt-7 text-center text-sm text-muted-foreground">
            {registering ? "Already have an account? " : "New to DeskFlow? "}
            <Link
              className="font-semibold text-indigo-600 hover:underline"
              href={registering ? "/login" : "/register"}
            >
              {registering ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
