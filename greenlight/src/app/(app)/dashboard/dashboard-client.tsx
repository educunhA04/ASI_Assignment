"use client";

import { useState } from "react";
import Link from "next/link";
import StatusChip from "@/components/ui/status-chip";
import KanbanBoard from "@/components/kanban/kanban-board";
import type { AssetStatus } from "@/types";

interface AssetRow {
  id: string;
  name: string;
  channel: string;
  status: AssetStatus;
  launch_date: string | null;
  created_at: string;
  campaign?: { id: string; name: string } | null;
  approval_instance?: { id: string; current_step: number; status: string } | null;
}

const ROLE_TITLES: Record<string, { title: string; sub: string }> = {
  marketing_lead: { title: "What needs me",     sub: "Your campaign health at a glance." },
  reviewer:       { title: "Awaiting my review", sub: "Assets where you are the active step." },
  creator:        { title: "My assets",           sub: "Everything you've submitted." },
};

type View = "board" | "list";

export default function DashboardClient({ assets, role = "marketing_lead" }: { assets: AssetRow[]; role?: string }) {
  const [view, setView] = useState<View>("board");
  const today = new Date();

  const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - today.getTime()) / 86400000);

  const awaiting      = assets.filter((a) => a.status === "in_review").length;
  const atRisk        = assets.filter((a) => a.launch_date && daysLeft(a.launch_date) <= 2 && a.status === "in_review").length;
  const blocked       = assets.filter((a) => a.status === "changes_requested").length;
  const approvedToday = assets.filter((a) => a.status === "approved" && new Date(a.created_at).toDateString() === today.toDateString()).length;

  const { title, sub } = ROLE_TITLES[role] ?? ROLE_TITLES.marketing_lead;
  const dateLabel = today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-10 pt-10 pb-6 border-b border-app">
        <div className="flex items-end justify-between mb-6">
          <div>
            <p className="text-xs font-medium text-muted-c uppercase tracking-widest mb-2">{dateLabel}</p>
            <h1 className="text-5xl font-display text-ink leading-none">{title}</h1>
            <p className="text-sm text-muted-c mt-2">{sub}</p>
          </div>
          <div className="flex items-center gap-3">
            {/* View toggle */}
            <div className="flex items-center bg-surface-2 rounded-lg p-1 gap-0.5">
              <button
                onClick={() => setView("board")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  view === "board" ? "bg-surface text-ink shadow-sm" : "text-muted-c hover:text-ink"
                }`}
              >
                <BoardIcon className="w-3.5 h-3.5" /> Board
              </button>
              <button
                onClick={() => setView("list")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  view === "list" ? "bg-surface text-ink shadow-sm" : "text-muted-c hover:text-ink"
                }`}
              >
                <ListIcon className="w-3.5 h-3.5" /> List
              </button>
            </div>
            <Link
              href="/assets/new"
              className="btn-press inline-flex items-center gap-1.5 text-xs font-semibold text-white px-4 py-2.5 rounded-lg transition-colors"
              style={{ background: "var(--accent)" }}
            >
              <span className="text-base leading-none">+</span> New asset
            </Link>
          </div>
        </div>

        {/* Metric cards */}
        <div className="grid grid-cols-4 gap-3 stagger">
          <MetricCard value={awaiting}      label="Awaiting"       sub="In review"           accent="orange" />
          <MetricCard value={atRisk}        label="At risk"        sub="≤ 2 days to launch"  accent="red"    />
          <MetricCard value={approvedToday} label="Approved today" sub="Cleared to ship"     accent="green"  />
          <MetricCard value={blocked}       label="Blocked"        sub="Changes requested"   accent="zinc"   />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto px-10 py-6 animate-fade-in">
        {assets.length === 0 ? (
          <div className="border border-dashed border-app rounded-2xl py-20 text-center">
            <p className="text-3xl font-display text-muted-c mb-3">Nothing here yet.</p>
            <p className="text-sm text-muted-c mb-5">Submit your first asset to start the approval flow.</p>
            <Link href="/assets/new" className="btn-press inline-flex text-sm font-semibold text-white px-5 py-2.5 rounded-xl" style={{ background: "var(--accent)" }}>
              Submit asset →
            </Link>
          </div>
        ) : view === "board" ? (
          <KanbanBoard assets={assets} />
        ) : (
          <ListView assets={assets} today={today} daysLeft={daysLeft} />
        )}
      </div>
    </div>
  );
}

function ListView({ assets, today, daysLeft }: {
  assets: AssetRow[];
  today: Date;
  daysLeft: (d: string) => number;
}) {
  return (
    <div className="border border-app rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-app bg-surface-2">
            {["Asset", "Stage", "Status", "Deadline"].map((h) => (
              <th key={h} className="text-left px-5 py-3.5 text-[10px] font-bold text-muted-c uppercase tracking-widest">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {assets.map((asset) => {
            const days = asset.launch_date ? daysLeft(asset.launch_date) : null;
            const isAtRisk = days !== null && days <= 2 && asset.status === "in_review";
            return (
              <tr key={asset.id} className="table-row-hover border-b border-app last:border-0 hover:bg-surface-2 transition-colors">
                <td className="px-5 py-4">
                  <Link href={`/assets/${asset.id}`} className="group">
                    <p className="font-medium text-ink group-hover:text-[var(--accent)] transition-colors">{asset.name}</p>
                    <p className="text-xs text-muted-c mt-0.5">{asset.campaign?.name} · <span className="capitalize">{asset.channel}</span></p>
                  </Link>
                </td>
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
  );
}

function MetricCard({ value, label, sub, accent }: { value: number; label: string; sub: string; accent: string }) {
  const colors: Record<string, { num: string; border: string; bg: string }> = {
    orange: { num: "text-orange-600 dark:text-orange-400", border: "border-orange-100 dark:border-orange-500/20", bg: "bg-orange-50/60 dark:bg-orange-500/10" },
    red:    { num: "text-[var(--accent)]",                  border: "border-red-100 dark:border-red-500/20",       bg: "bg-red-50/60 dark:bg-red-500/10" },
    green:  { num: "text-green-600 dark:text-green-400",    border: "border-green-100 dark:border-green-500/20",   bg: "bg-green-50/60 dark:bg-green-500/10" },
    zinc:   { num: "text-ink-soft",                         border: "border-app",                                  bg: "bg-surface-2" },
  };
  const c = colors[accent] ?? colors.zinc;
  return (
    <div className={`metric-card border ${c.border} ${c.bg} rounded-2xl px-5 py-4 cursor-default animate-fade-up`}>
      <p className={`text-4xl font-display tabular-nums ${c.num} mb-1`}>{value}</p>
      <p className="text-sm font-medium text-ink-soft">{label}</p>
      <p className="text-xs text-muted-c mt-0.5">{sub}</p>
    </div>
  );
}

function BoardIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5}><rect x="1" y="1" width="4" height="14" rx="1" /><rect x="6" y="1" width="4" height="10" rx="1" /><rect x="11" y="1" width="4" height="12" rx="1" /></svg>;
}
function ListIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5}><line x1="2" y1="4" x2="14" y2="4" /><line x1="2" y1="8" x2="14" y2="8" /><line x1="2" y1="12" x2="14" y2="12" /></svg>;
}
