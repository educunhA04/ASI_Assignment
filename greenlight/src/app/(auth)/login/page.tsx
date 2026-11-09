import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-zinc-950 flex">
      {/* Left — branding */}
      <div className="hidden lg:flex flex-col justify-between w-1/2 p-14 border-r border-white/5">
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-full bg-green-500 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-white" />
          </div>
          <span className="text-sm font-semibold text-white">Greenlight</span>
        </div>
        <div>
          <p className="text-6xl font-display text-white leading-tight mb-4">
            Nothing ships<br />unapproved.
          </p>
          <p className="text-sm text-zinc-500 max-w-xs leading-relaxed">
            One living version per asset. One clear path to cleared to ship.
            For retail marketing teams that move fast.
          </p>
        </div>
        <div className="flex gap-8 text-xs text-zinc-600">
          <span>−57% cycle time</span>
          <span>94% on-time launches</span>
          <span>Auditable sign-off</span>
        </div>
      </div>

      {/* Right — form */}
      <div className="flex-1 flex items-center justify-center px-8 animate-fade-up">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2.5 mb-10">
            <div className="w-5 h-5 rounded-full bg-green-500 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-white" />
            </div>
            <span className="text-sm font-semibold text-white">Greenlight</span>
          </div>
          <h1 className="text-2xl font-display text-white mb-1">Sign in</h1>
          <p className="text-sm text-zinc-500 mb-8">Welcome back to Northwind Goods.</p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
