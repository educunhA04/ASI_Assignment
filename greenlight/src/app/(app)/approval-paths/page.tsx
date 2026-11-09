import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import NewPathForm from "./new-path-form";
import PathPipeline from "./path-pipeline";

export default async function ApprovalPathsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: paths } = await supabase
    .from("approval_paths")
    .select("*, steps:approval_steps(*)")
    .order("created_at", { ascending: false });

  const { data: assetCounts } = await supabase
    .from("assets")
    .select("approval_path_id")
    .neq("status", "archived");

  const countByPath = (assetCounts ?? []).reduce<Record<string, number>>((acc, a) => {
    if (a.approval_path_id) acc[a.approval_path_id] = (acc[a.approval_path_id] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="px-10 py-10 max-w-5xl mx-auto animate-fade-up">
      <div className="flex items-end justify-between mb-10">
        <div>
          <p className="text-xs font-medium text-zinc-400 uppercase tracking-widest mb-2">Configuration</p>
          <h1 className="text-5xl font-display text-zinc-900 leading-none">Approval paths</h1>
          <p className="text-sm text-zinc-400 mt-2">Templates that define who reviews assets, in what order, and when.</p>
        </div>
        <NewPathForm />
      </div>

      {(paths ?? []).length === 0 ? (
        <div className="border border-dashed border-zinc-200 rounded-2xl py-20 text-center">
          <p className="text-3xl font-display text-zinc-200 mb-3">No paths yet.</p>
          <p className="text-sm text-zinc-400">Create at least one approval path before submitting assets.</p>
        </div>
      ) : (
        <div className="space-y-5 stagger">
          {(paths ?? []).map((path) => {
            const steps = (path.steps ?? []).sort((a: { step_order: number }, b: { step_order: number }) => a.step_order - b.step_order);
            const count = countByPath[path.id] ?? 0;
            return (
              <PathPipeline
                key={path.id}
                path={path}
                steps={steps}
                assetCount={count}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
