export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok", frontend: "up" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
