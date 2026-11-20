import type { AssetStatus } from "@/types";

const CONFIG: Record<AssetStatus, { label: string; dot: string; text: string; bg: string; pulse?: boolean }> = {
  draft:             { label: "Draft",             dot: "bg-zinc-400",   text: "text-zinc-500 dark:text-zinc-400",   bg: "bg-zinc-100 dark:bg-white/10",      pulse: false },
  in_review:         { label: "In Review",         dot: "bg-orange-400", text: "text-orange-700 dark:text-orange-300",bg: "bg-orange-50 dark:bg-orange-500/15", pulse: true  },
  changes_requested: { label: "Changes Requested", dot: "bg-red-500",    text: "text-red-700 dark:text-red-300",      bg: "bg-red-50 dark:bg-red-500/15",      pulse: false },
  approved:          { label: "Approved",          dot: "bg-green-500",  text: "text-green-700 dark:text-green-300",  bg: "bg-green-50 dark:bg-green-500/15",  pulse: false },
  archived:          { label: "Archived",          dot: "bg-zinc-300",   text: "text-zinc-400",                       bg: "bg-zinc-50 dark:bg-white/5",        pulse: false },
};

export default function StatusChip({ status }: { status: AssetStatus }) {
  const { label, dot, text, bg, pulse } = CONFIG[status] ?? CONFIG.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${text} ${bg}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot} ${pulse ? "status-pulse" : ""}`} />
      {label}
    </span>
  );
}
