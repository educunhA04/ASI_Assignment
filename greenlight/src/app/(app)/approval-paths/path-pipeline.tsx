"use client";

import type { ReviewerType } from "@/types";

interface Step {
  id: string;
  step_order: number;
  reviewer_type: ReviewerType;
  sla_hours: number;
}

interface Path {
  id: string;
  name: string;
  description: string | null;
  applies_when: string | null;
}

const STEP_CONFIG = {
  brand: {
    label: "Brand",
    bg: "bg-blue-500",
    ring: "ring-blue-200",
    text: "text-blue-700",
    lightBg: "bg-blue-50",
    icon: BrandIcon,
  },
  legal: {
    label: "Legal",
    bg: "bg-amber-500",
    ring: "ring-amber-200",
    text: "text-amber-700",
    lightBg: "bg-amber-50",
    icon: LegalIcon,
  },
  exec: {
    label: "Exec",
    bg: "bg-violet-500",
    ring: "ring-violet-200",
    text: "text-violet-700",
    lightBg: "bg-violet-50",
    icon: ExecIcon,
  },
  peer: {
    label: "Peer",
    bg: "bg-emerald-500",
    ring: "ring-emerald-200",
    text: "text-emerald-700",
    lightBg: "bg-emerald-50",
    icon: BrandIcon,
  },
  career_service: {
    label: "Career Service",
    bg: "bg-sky-500",
    ring: "ring-sky-200",
    text: "text-sky-700",
    lightBg: "bg-sky-50",
    icon: LegalIcon,
  },
  mentor: {
    label: "Mentor",
    bg: "bg-rose-500",
    ring: "ring-rose-200",
    text: "text-rose-700",
    lightBg: "bg-rose-50",
    icon: ExecIcon,
  },
};

export default function PathPipeline({ path, steps, assetCount }: {
  path: Path;
  steps: Step[];
  assetCount: number;
}) {
  return (
    <div className="border border-app rounded-2xl overflow-hidden hover:border-[var(--border-strong)] transition-colors animate-fade-up">
      {/* Header */}
      <div className="px-6 pt-5 pb-4 border-b border-app flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-semibold text-ink">{path.name}</h3>
            {path.applies_when && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--accent)] bg-red-50 border border-red-100 px-2 py-0.5 rounded-full uppercase tracking-wider">
                <span className="text-red-400"></span> Auto-routes
              </span>
            )}
          </div>
          {path.description && <p className="text-xs text-muted-c">{path.description}</p>}
          {path.applies_when && (
            <p className="text-xs text-muted-c mt-1">
              Applies when name contains: <span className="font-mono text-ink-soft bg-surface-2 px-1.5 py-0.5 rounded text-[11px]">{path.applies_when}</span>
            </p>
          )}
        </div>
        <span className="text-xs text-muted-c tabular-nums shrink-0 ml-4">{assetCount} asset{assetCount !== 1 ? "s" : ""}</span>
      </div>

      {/* Pipeline visualisation */}
      <div className="px-6 py-5 bg-surface-2/50">
        <div className="flex items-center gap-0">
          {/* Submit node */}
          <PipelineNode
            icon={<SubmitDot />}
            label="Submit"
            sublabel="Creator"
            bg="bg-zinc-800"
            textColor="text-muted-c"
            isFirst
          />

          {steps.map((step, i) => {
            const cfg = STEP_CONFIG[step.reviewer_type] ?? STEP_CONFIG.brand;
            const Icon = cfg.icon;
            return (
              <PipelineNode
                key={step.id}
                icon={<Icon />}
                label={cfg.label}
                sublabel={`SLA ${step.sla_hours}h`}
                bg={cfg.bg}
                textColor={cfg.text}
                ring={cfg.ring}
                isLast={i === steps.length - 1}
              />
            );
          })}

          {/* Ship node */}
          <ShipNode />
        </div>
      </div>
    </div>
  );
}

function PipelineNode({
  icon, label, sublabel, bg, textColor, ring, isFirst = false, isLast = false,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel: string;
  bg: string;
  textColor: string;
  ring?: string;
  isFirst?: boolean;
  isLast?: boolean;
}) {
  return (
    <div className="flex items-center">
      {/* Connector line before (except first) */}
      {!isFirst && (
        <div className="relative flex items-center w-10">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full h-px bg-surface-2" />
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 w-2 h-2 rotate-45 border-t border-r border-[var(--border-strong)] translate-x-2" />
        </div>
      )}

      {/* Node */}
      <div className="flex flex-col items-center gap-1.5">
        <div className={`w-10 h-10 rounded-full ${bg} ${ring ? `ring-4 ${ring}` : ""} flex items-center justify-center shadow-sm`}>
          {icon}
        </div>
        <div className="text-center">
          <p className="text-xs font-semibold text-ink-soft">{label}</p>
          <p className={`text-[10px] font-medium ${textColor}`}>{sublabel}</p>
        </div>
      </div>
    </div>
  );
}

function ShipNode() {
  return (
    <div className="flex items-center">
      <div className="relative flex items-center w-10">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full h-px bg-green-300" style={{ background: "linear-gradient(90deg, #d1d5db, #86efac)" }} />
        </div>
        <div className="absolute left-1/2 -translate-x-1/2 w-2 h-2 rotate-45 border-t border-r border-green-300 translate-x-2" />
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <div className="w-10 h-10 rounded-full bg-green-500 ring-4 ring-green-100 flex items-center justify-center shadow-sm">
          <ShipCheckIcon />
        </div>
        <div className="text-center">
          <p className="text-xs font-semibold text-ink-soft">Ship</p>
          <p className="text-[10px] font-medium text-green-600">Cleared</p>
        </div>
      </div>
    </div>
  );
}

function SubmitDot() {
  return <div className="w-3 h-3 rounded-full bg-zinc-400" />;
}

function BrandIcon() {
  return (
    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
    </svg>
  );
}

function LegalIcon() {
  return (
    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0012 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 01-2.031.352 5.988 5.988 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 01-2.031.352 5.989 5.989 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971z" />
    </svg>
  );
}

function ExecIcon() {
  return (
    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );
}

function ShipCheckIcon() {
  return (
    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
    </svg>
  );
}
