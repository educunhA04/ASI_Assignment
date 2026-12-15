import GreenlightMark from "@/components/ui/greenlight-mark";

export default function TrilhoLinkExpiredPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-app px-6">
      <div className="w-full max-w-sm text-center animate-fade-up">
        <div className="flex justify-center mb-8">
          <GreenlightMark size={28} />
        </div>
        <h1 className="text-2xl font-display text-ink mb-3">This link has expired.</h1>
        <p className="text-sm text-muted-c leading-relaxed">Open it again from Trilho.</p>
      </div>
    </div>
  );
}
