import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md p-12">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="my-4 text-muted-foreground">We couldn’t find that page.</p>
      <Link className="text-indigo-600 underline" href="/tickets">
        Return to tickets
      </Link>
    </main>
  );
}
