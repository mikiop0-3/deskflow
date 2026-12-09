"use client";
import { ErrorState } from "@/components/shared";
export default function ErrorPage({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="p-8">
      <ErrorState
        error={new Error("This page could not be loaded. Please try again.")}
        retry={reset}
      />
    </div>
  );
}
