"use client";
import { useEffect, useState, type ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15000,
            refetchOnWindowFocus: true,
            retry: (count, error) =>
              count < 1 &&
              (!(error instanceof ApiError) ||
                error.status >= 500 ||
                error.status === 0),
          },
          mutations: { retry: false },
        },
      }),
  );
  useEffect(() => {
    let redirecting = false;
    const finishSession = (event: Event) => {
      // Ignore late 401s after successful logout. A full navigation also discards
      // mounted query observers and all data belonging to the previous session.
      if (redirecting) return;
      redirecting = true;
      void client.cancelQueries();
      client.clear();
      window.location.replace(
        event.type === "deskflow:signed-out" ? "/login" : "/login?expired=1",
      );
    };
    window.addEventListener("deskflow:unauthorized", finishSession);
    window.addEventListener("deskflow:signed-out", finishSession);
    return () => {
      window.removeEventListener("deskflow:unauthorized", finishSession);
      window.removeEventListener("deskflow:signed-out", finishSession);
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
export const useSession = () =>
  useQuery({
    queryKey: ["session"],
    queryFn: api.me,
    staleTime: 0,
    refetchInterval: 30000,
  });
