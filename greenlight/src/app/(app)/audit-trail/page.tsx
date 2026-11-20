import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import type { AuditAction } from "@/types";

const ACTION_LABELS: Record<AuditAction, { label: string; color: string }> = {
  submitted:        { label: "Submitted",         color: "text-blue-600 bg-blue-50" },
  routed:           { label: "Routed",             color: "text-purple-600 bg-purple-50" },
  approved_step:    { label: "Approved step",      color: "text-green-600 bg-green-50" },
  changes_requested:{ label: "Changes requested",  color: "text-[var(--accent)] bg-red-50" },
  new_version:      { label: "New version",        color: "text-orange-600 bg-orange-50" },
  fully_approved:   { label: "Fully approved",     color: "text-green-700 bg-green-100" },
  archived:         { label: "Archived",           color: "text-muted-c bg-surface-2" },
};

export default async function AuditTrailPage({ searchParams }: { searchParams: Promise<{ asset?: string }> }) {
  const { asset: assetFilter } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let query = supabase
    .from("audit_events")
    .select(`
      *,
      actor:users!audit_events_actor_id_fkey(full_name, role),
      asset:assets(id, name, campaign:campaigns(name))
    `)
    .order("created_at", { ascending: false })
    .limit(100);

  if (assetFilter) query = query.eq("asset_id", assetFilter);

  const { data: events } = await query;

  return (
    <div className="px-8 py-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink">Audit trail</h1>
        <p className="text-sm text-muted-c mt-1">Immutable record of every approval action.</p>
      </div>

      {(events ?? []).length === 0 ? (
        <div className="border border-app rounded-xl p-16 text-center">
          <p className="text-sm text-muted-c">No events yet.</p>
        </div>
      ) : (
        <div className="border border-app rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-app bg-surface-2">
                {["When", "Actor", "Action", "Asset"].map((h) => (
                  <th key={h} className="text-left px-5 py-3 text-xs font-medium text-muted-c uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(events ?? []).map((event) => {
                const cfg = ACTION_LABELS[event.action as AuditAction] ?? { label: event.action, color: "text-muted-c bg-surface-2" };
                return (
                  <tr key={event.id} className="hover:bg-surface-2 transition-colors">
                    <td className="px-5 py-3.5 text-xs text-muted-c whitespace-nowrap">
                      {new Date(event.created_at).toLocaleDateString("en-GB", {
                        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                      })}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs font-medium text-ink">{event.actor?.full_name}</p>
                      <p className="text-xs text-muted-c capitalize">{event.actor?.role?.replace("_", " ")}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
                        {cfg.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {event.asset ? (
                        <div>
                          <p className="text-xs font-medium text-ink">{event.asset.name}</p>
                          <p className="text-xs text-muted-c">{event.asset.campaign?.name}</p>
                        </div>
                      ) : <span className="text-xs text-muted-c">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
