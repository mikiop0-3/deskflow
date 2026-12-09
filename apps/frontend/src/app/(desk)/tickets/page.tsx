import { Suspense } from "react";
import { TicketList } from "@/components/ticket-list";
export default function TicketsPage() {
  return (
    <Suspense fallback={<p>Loading tickets…</p>}>
      <TicketList />
    </Suspense>
  );
}
