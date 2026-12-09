import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
export default function RegisterPage() {
  return (
    <Suspense fallback={<p className="p-8">Loading registration…</p>}>
      <AuthForm mode="register" />
    </Suspense>
  );
}
