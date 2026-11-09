import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import AssetsClient from "./assets-client";

export default async function AssetsPage({ searchParams }: { searchParams: Promise<{ status?: string; channel?: string }> }) {
  const { status: statusFilter, channel: channelFilter } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let query = supabase
    .from("assets")
    .select(`*, campaign:campaigns(id, name), approval_instance:approval_instances(id, current_step, status)`)
    .neq("status", "archived")
    .order("created_at", { ascending: false });

  if (statusFilter) query = query.eq("status", statusFilter);
  if (channelFilter) query = query.eq("channel", channelFilter);

  const { data: assets } = await query;

  return (
    <div className="px-10 py-10 max-w-5xl mx-auto animate-fade-up">
      <div className="flex items-end justify-between mb-8">
        <div>
          <p className="text-xs font-medium text-zinc-400 uppercase tracking-widest mb-2">Review</p>
          <h1 className="text-5xl font-display text-zinc-900 leading-none">Asset review</h1>
        </div>
        <Link href="/assets/new" className="btn-press inline-flex items-center gap-1.5 text-sm font-semibold text-white px-4 py-2.5 rounded-xl transition-colors" style={{ background: "var(--accent)" }}>
          + Submit asset
        </Link>
      </div>

      <AssetsClient assets={assets ?? []} activeStatus={statusFilter} activeChannel={channelFilter} />
    </div>
  );
}
