import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { describeInvite, type AppRole, type ReviewerType } from "@/lib/accounts/roles";
import GreenlightMark from "@/components/ui/greenlight-mark";
import ThemeToggle from "@/components/ui/theme-toggle";
import JoinForm from "./join-form";

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function JoinPage({ params }: PageProps) {
  const { token } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_invite", { p_invite_id: token });
  const invite = data?.[0];

  const isValid = invite && invite.valid;

  return (
    <div className="min-h-screen flex bg-app">
      {/* Left brand panel */}
      <div className="hidden lg:flex flex-col justify-between w-1/2 p-14" style={{ background: "var(--sidebar-bg)" }}>
        <Link href="/" className="flex items-center gap-2.5 w-fit group">
          <GreenlightMark size={20} />
          <span className="text-sm font-semibold text-white group-hover:text-zinc-200 transition-colors">Greenlight</span>
        </Link>
        <div>
          <p className="text-6xl font-display text-white leading-tight mb-4">
            You&apos;re invited<br />to Greenlight.
          </p>
          <p className="text-sm text-zinc-400 max-w-xs leading-relaxed">
            One living version per asset. One clear path to cleared to ship. For retail marketing teams that move fast.
          </p>
        </div>
        <div className="flex gap-8 text-xs text-zinc-600">
          <span>Brand · Legal · Exec</span>
          <span>One living version</span>
          <span>Full audit trail</span>
        </div>
      </div>

      {/* Right form / invalid state */}
      <div className="flex-1 flex items-center justify-center px-8 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggle className="w-9 h-9 border border-app text-muted-c hover:text-ink" />
        </div>
        <div className="w-full max-w-sm animate-fade-up">
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-10 w-fit">
            <GreenlightMark size={20} />
            <span className="text-sm font-semibold text-ink">Greenlight</span>
          </Link>

          {isValid ? (
            <>
              <h1 className="text-3xl font-display text-ink mb-1">Create your account</h1>
              <p className="text-sm text-muted-c mb-8">Complete your invitation to Greenlight.</p>
              <JoinForm
                token={token}
                inviteDescription={describeInvite(
                  invite.role as AppRole | null,
                  invite.reviewer_type as ReviewerType | null
                )}
              />
            </>
          ) : (
            <div className="text-center">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center mx-auto mb-6">
                <svg className="w-7 h-7 text-[var(--accent)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                </svg>
              </div>
              <h1 className="text-2xl font-display text-ink mb-3">This invite is not valid</h1>
              <p className="text-sm text-muted-c mb-8 leading-relaxed">
                This link may have already been used. Ask your admin to send you a new invitation.
              </p>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-semibold text-ink hover:text-muted-c transition-colors"
              >
                ← Back to sign in
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
