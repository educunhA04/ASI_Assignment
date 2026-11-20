"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import StatusChip from "@/components/ui/status-chip";
import type { AssetStatus } from "@/types";

interface AssetRow {
  id: string;
  name: string;
  channel: string;
  status: AssetStatus;
  launch_date: string | null;
  created_at: string;
  campaign?: { id: string; name: string } | null;
  approval_instance?: { id: string; current_step: number } | null;
}

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "",                   label: "All" },
  { value: "in_review",          label: "In Review" },
  { value: "changes_requested",  label: "Blocked" },
  { value: "approved",           label: "Approved" },
  { value: "draft",              label: "Draft" },
];

const CHANNEL_FILTERS = ["social", "email", "paid", "web", "in-store", "other"];

export default function AssetsClient({ assets, activeStatus, activeChannel }: {
  assets: AssetRow[];
  activeStatus?: string;
  activeChannel?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const today = new Date();

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams();
    if (key !== "status" && activeStatus) params.set("status", activeStatus);
    if (key !== "channel" && activeChannel) params.set("channel", activeChannel);
    if (value) params.set(key, value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <>
      {/* Filters */}
      <div className="flex items-center gap-4 mb-6 flex-wrap">
        {/* Status chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_FILTERS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setFilter("status", value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                (activeStatus ?? "") === value
                  ? "bg-[var(--accent)] text-white"
                  : "bg-surface-2 text-muted-c hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="w-px h-5 bg-surface-2" />

        {/* Channel filter */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setFilter("channel", "")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors capitalize ${
              !activeChannel ? "bg-[var(--accent)] text-white" : "bg-surface-2 text-muted-c hover:bg-surface-2"
            }`}
          >
            All channels
          </button>
          {CHANNEL_FILTERS.map((ch) => (
            <button
              key={ch}
              onClick={() => setFilter("channel", ch)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors capitalize ${
                activeChannel === ch ? "bg-[var(--accent)] text-white" : "bg-surface-2 text-muted-c hover:bg-surface-2"
              }`}
            >
              {ch}
            </button>
          ))}
        </div>

        <span className="ml-auto text-xs text-muted-c tabular-nums">{assets.length} asset{assets.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Table */}
      {assets.length === 0 ? (
        <div className="border border-dashed border-app rounded-2xl py-16 text-center">
          <p className="text-2xl font-display text-muted-c mb-2">Nothing matches.</p>
          <p className="text-sm text-muted-c">Try a different filter.</p>
        </div>
      ) : (
        <div className="border border-app rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-app bg-surface-2">
                {["Asset", "Campaign", "Stage", "Status", "Deadline"].map((h) => (
                  <th key={h} className="text-left px-5 py-3.5 text-[10px] font-bold text-muted-c uppercase tracking-widest">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => {
                const days = asset.launch_date
                  ? Math.ceil((new Date(asset.launch_date).getTime() - today.getTime()) / 86400000)
                  : null;
                const isAtRisk = days !== null && days <= 2 && asset.status === "in_review";
                return (
                  <tr key={asset.id} className="table-row-hover border-b border-app last:border-0 hover:bg-surface-2 transition-colors">
                    <td className="px-5 py-4">
                      <Link href={`/assets/${asset.id}`} className="group">
                        <p className="font-medium text-ink group-hover:text-[var(--accent)] transition-colors">{asset.name}</p>
                        <p className="text-xs text-muted-c mt-0.5 capitalize">{asset.channel}</p>
                      </Link>
                    </td>
                    <td className="px-5 py-4 text-xs text-muted-c">{asset.campaign?.name ?? "—"}</td>
                    <td className="px-5 py-4">
                      {asset.approval_instance
                        ? <span className="text-xs font-medium text-muted-c tabular-nums">Step {asset.approval_instance.current_step}</span>
                        : <span className="text-muted-c">—</span>}
                    </td>
                    <td className="px-5 py-4"><StatusChip status={asset.status} /></td>
                    <td className="px-5 py-4">
                      {days !== null && asset.launch_date ? (
                        <span className={`text-xs font-medium tabular-nums ${isAtRisk ? "text-[var(--accent)]" : "text-muted-c"}`}>
                          {isAtRisk && <span className="mr-1">⚑</span>}
                          {new Date(asset.launch_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                          <span className="text-muted-c font-normal ml-1">{days >= 0 ? `${days}d` : "overdue"}</span>
                        </span>
                      ) : <span className="text-muted-c">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
