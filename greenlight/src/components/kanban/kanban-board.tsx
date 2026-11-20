"use client";

import { useState, useMemo } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import type { AssetStatus } from "@/types";

interface AssetCard {
  id: string;
  name: string;
  channel: string;
  status: AssetStatus;
  launch_date: string | null;
  campaign?: { id: string; name: string } | null;
  approval_instance?: { id: string; current_step: number; status: string } | null;
}

interface Column {
  id: string;
  label: string;
  status: AssetStatus[];
  color: string;
  dot: string;
  headerBg: string;
}

const COLUMNS: Column[] = [
  { id: "draft",    label: "Draft",             status: ["draft"],             color: "border-app",                           dot: "bg-zinc-400",   headerBg: "bg-surface-2" },
  { id: "review",   label: "In Review",         status: ["in_review"],         color: "border-orange-200 dark:border-orange-500/25", dot: "bg-orange-400", headerBg: "bg-orange-50 dark:bg-orange-500/10" },
  { id: "blocked",  label: "Changes Requested", status: ["changes_requested"], color: "border-red-200 dark:border-red-500/25",       dot: "bg-red-500",    headerBg: "bg-red-50 dark:bg-red-500/10" },
  { id: "approved", label: "Approved",          status: ["approved"],          color: "border-green-200 dark:border-green-500/25",   dot: "bg-green-500",  headerBg: "bg-green-50 dark:bg-green-500/10" },
];

export default function KanbanBoard({ assets: initialAssets }: { assets: AssetCard[] }) {
  const [assets, setAssets] = useState(initialAssets);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const activeAsset = useMemo(() => assets.find((a) => a.id === activeId), [assets, activeId]);

  const columnAssets = useMemo(() =>
    COLUMNS.reduce<Record<string, AssetCard[]>>((acc, col) => {
      acc[col.id] = assets.filter((a) => col.status.includes(a.status));
      return acc;
    }, {}),
  [assets]);

  function onDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over) return;

    const activeColId = COLUMNS.find((c) =>
      c.status.includes(assets.find((a) => a.id === active.id)?.status ?? "draft")
    )?.id;
    const overColId = COLUMNS.find((c) =>
      c.status.includes(assets.find((a) => a.id === over.id)?.status ?? "draft")
    )?.id ?? over.id;

    if (!activeColId || activeColId !== overColId) return;

    const colAssets = columnAssets[activeColId];
    const oldIdx = colAssets.findIndex((a) => a.id === active.id);
    const newIdx = colAssets.findIndex((a) => a.id === over.id);
    if (oldIdx === newIdx) return;

    const reordered = arrayMove(colAssets, oldIdx, newIdx);
    setAssets((prev) => {
      const others = prev.filter((a) => !reordered.find((r) => r.id === a.id));
      return [...others, ...reordered];
    });
  }

  const today = new Date();

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className="flex gap-4 h-full overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
          const cards = columnAssets[col.id] ?? [];
          return (
            <div key={col.id} className={`flex flex-col shrink-0 w-72 rounded-2xl border ${col.color} overflow-hidden`}>
              {/* Column header */}
              <div className={`${col.headerBg} px-4 py-3 border-b ${col.color} flex items-center justify-between`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                  <span className="text-xs font-bold text-ink-soft uppercase tracking-widest">{col.label}</span>
                </div>
                <span className="text-xs font-semibold text-muted-c tabular-nums">{cards.length}</span>
              </div>

              {/* Cards */}
              <div className="flex-1 p-2 space-y-2 overflow-y-auto" style={{ minHeight: 120 }}>
                <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  {cards.map((card) => (
                    <SortableCard key={card.id} card={card} today={today} />
                  ))}
                </SortableContext>
                {cards.length === 0 && (
                  <div className="flex items-center justify-center h-20 rounded-xl border border-dashed border-app">
                    <span className="text-xs text-muted-c">Empty</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <DragOverlay>
        {activeAsset && <CardContent card={activeAsset} today={today} isDragging />}
      </DragOverlay>
    </DndContext>
  );
}

function SortableCard({ card, today }: { card: AssetCard; today: Date }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <CardContent card={card} today={today} />
    </div>
  );
}

function CardContent({ card, today, isDragging = false }: { card: AssetCard; today: Date; isDragging?: boolean }) {
  const days = card.launch_date
    ? Math.ceil((new Date(card.launch_date).getTime() - today.getTime()) / 86400000)
    : null;
  const isAtRisk = days !== null && days <= 2 && card.status === "in_review";
  const steps = card.approval_instance?.current_step;

  return (
    <div className={`bg-surface rounded-xl border border-app p-3.5 cursor-grab select-none transition-shadow ${
      isDragging ? "shadow-2xl rotate-1 scale-105 cursor-grabbing" : "hover:shadow-md hover:-translate-y-0.5 transition-transform"
    }`} style={{ transition: "box-shadow 0.15s ease, transform 0.15s ease" }}>
      <Link
        href={`/assets/${card.id}`}
        onClick={(e) => e.stopPropagation()}
        className="block"
        draggable={false}
      >
        <p className="text-xs font-semibold text-ink leading-snug mb-2 hover:text-[var(--accent)] transition-colors">
          {card.name}
        </p>
      </Link>

      <div className="flex items-center gap-1.5 mb-3">
        <span className="text-[10px] font-medium text-muted-c bg-surface-2 border border-app px-1.5 py-0.5 rounded-md capitalize">
          {card.channel}
        </span>
        {card.campaign && (
          <span className="text-[10px] text-muted-c truncate">{card.campaign.name}</span>
        )}
      </div>

      {/* Step progress */}
      {steps && (
        <div className="flex items-center gap-1 mb-3">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`h-1 flex-1 rounded-full transition-colors ${
              s < steps ? "bg-green-400" :
              s === steps ? "bg-orange-400" :
              "bg-surface-2"
            }`} />
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between">
        {days !== null ? (
          <span className={`text-[10px] font-semibold tabular-nums ${isAtRisk ? "text-[var(--accent)]" : "text-muted-c"}`}>
            {isAtRisk && "⚑ "}
            {card.launch_date && new Date(card.launch_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
          </span>
        ) : <span />}
        {isAtRisk && (
          <span className="text-[10px] font-bold text-[var(--accent)] bg-red-50 px-1.5 py-0.5 rounded-md">At risk</span>
        )}
      </div>
    </div>
  );
}
