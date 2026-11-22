import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import GreenlightMark from "@/components/ui/greenlight-mark";
import SignOutButton from "./sign-out-button";

export default async function PendingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-screen flex items-center justify-center bg-app px-6">
      <div className="w-full max-w-sm text-center animate-fade-up">
        <div className="flex justify-center mb-8">
          <GreenlightMark size={28} />
        </div>

        <div className="w-14 h-14 rounded-2xl bg-surface border border-app flex items-center justify-center mx-auto mb-6">
          <svg className="w-7 h-7 text-muted-c" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>

        <h1 className="text-2xl font-display text-ink mb-3">Waiting for access</h1>
        <p className="text-sm text-muted-c leading-relaxed mb-8">
          Your account is waiting for an admin to assign a role. You&apos;ll be able to access Greenlight once they do.
        </p>

        <SignOutButton />
      </div>
    </div>
  );
}
