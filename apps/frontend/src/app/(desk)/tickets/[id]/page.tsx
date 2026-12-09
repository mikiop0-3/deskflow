import { Suspense } from "react";
import { TicketDetail } from "@/components/ticket-detail";
export default async function TicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<p>Loading ticket…</p>}>
      <TicketDetail id={id} />
    </Suspense>
  );
}
