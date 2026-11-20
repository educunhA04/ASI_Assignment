import Link from "next/link";
import LoginForm from "./login-form";
import ThemeToggle from "@/components/ui/theme-toggle";
import GreenlightMark from "@/components/ui/greenlight-mark";

export default function LoginPage() {
  return (
    <div className="min-h-screen flex bg-app">
      {/* Left — brand panel (always dark, echoes the landing) */}
      <div className="hidden lg:flex flex-col justify-between w-1/2 p-14" style={{ background: "var(--sidebar-bg)" }}>
        <Link href="/" className="flex items-center gap-2.5 w-fit group">
          <GreenlightMark size={20} />
          <span className="text-sm font-semibold text-white group-hover:text-zinc-200 transition-colors">Greenlight</span>
        </Link>
        <div>
          <p className="text-6xl font-display text-white leading-tight mb-4">
            Nothing ships<br />unapproved.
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

      {/* Right — form */}
      <div className="flex-1 flex items-center justify-center px-8 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggle className="w-9 h-9 border border-app text-muted-c hover:text-ink" />
        </div>
        <div className="w-full max-w-sm animate-fade-up">
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-10 w-fit">
            <GreenlightMark size={20} />
            <span className="text-sm font-semibold text-ink">Greenlight</span>
          </Link>
          <h1 className="text-3xl font-display text-ink mb-1">Sign in</h1>
          <p className="text-sm text-muted-c mb-8">Welcome back to Greenlight.</p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
