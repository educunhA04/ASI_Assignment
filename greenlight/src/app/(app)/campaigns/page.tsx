import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import NewCampaignForm from "./new-campaign-form";

export default async function CampaignsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("*, assets(id, status)")
    .order("launch_date", { ascending: true });

  const all = campaigns ?? [];

  return (
    <div className="px-8 py-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-ink">Campaigns</h1>
          <p className="text-sm text-muted-c mt-1">{all.length} campaign{all.length !== 1 ? "s" : ""}</p>
        </div>
        <NewCampaignForm />
      </div>

      {all.length === 0 ? (
        <div className="border border-app rounded-xl p-16 text-center">
          <p className="text-sm text-muted-c mb-3">No campaigns yet.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {all.map((c) => {
            const assets = c.assets ?? [];
            const approved = assets.filter((a: { status: string }) => a.status === "approved").length;
            const inReview = assets.filter((a: { status: string }) => a.status === "in_review").length;
            const blocked = assets.filter((a: { status: string }) => a.status === "changes_requested").length;
            const launchDate = new Date(c.launch_date);
            const daysLeft = Math.ceil((launchDate.getTime() - Date.now()) / 86400000);

            return (
              <Link
                key={c.id}
                href={`/campaigns/${c.id}`}
                className="flex items-center justify-between border border-app rounded-xl px-6 py-4 hover:bg-surface-2 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${c.status === "active" ? "bg-green-500" : "bg-gray-300"}`} />
                  <div>
                    <p className="font-medium text-ink">{c.name}</p>
                    {c.description && <p className="text-xs text-muted-c mt-0.5 truncate max-w-xs">{c.description}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-6 text-xs text-muted-c">
                  <span>{assets.length} asset{assets.length !== 1 ? "s" : ""}</span>
                  {inReview > 0 && <span className="text-orange-600">{inReview} in review</span>}
                  {blocked > 0 && <span className="text-[var(--accent)]">{blocked} blocked</span>}
                  {approved > 0 && <span className="text-green-600">{approved} approved</span>}
                  <span className={daysLeft < 7 ? "text-[var(--accent)] font-medium" : ""}>
                    {launchDate.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    {daysLeft >= 0 ? ` · ${daysLeft}d` : " · past"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
