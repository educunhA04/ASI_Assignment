"use client";

import { useState } from "react";
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  needsReviewerType,
  describeInvite,
  buildInviteUrl,
} from "@/lib/accounts/roles";
import type { AppRole, ReviewerType } from "@/lib/accounts/roles";
import { assignRoleAction, createInviteAction, revokeInviteAction } from "./actions";

const REVIEWER_TYPES: ReviewerType[] = ["brand", "legal", "exec"];
const REVIEWER_TYPE_LABELS: Record<ReviewerType, string> = {
  brand: "Brand",
  legal: "Legal",
  exec: "Exec",
};

interface Member {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  reviewer_type: ReviewerType | null;
}

interface Invite {
  id: string;
  role: AppRole | null;
  reviewer_type: ReviewerType | null;
  label: string | null;
  created_at: string;
  revoked: boolean;
}

interface TeamClientProps {
  members: Member[];
  invites: Invite[];
}

function MemberRow({ member }: { member: Member }) {
  const [selectedRole, setSelectedRole] = useState<AppRole>(member.role);
  const [selectedReviewerType, setSelectedReviewerType] = useState<ReviewerType | null>(
    member.reviewer_type
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    setLoading(true);
    setError(null);
    setSaved(false);
    const result = await assignRoleAction(
      member.id,
      selectedRole,
      needsReviewerType(selectedRole) ? selectedReviewerType : null
    );
    if (result.error) {
      setError(result.error);
    } else {
      setSaved(true);
    }
    setLoading(false);
  }

  const changed =
    selectedRole !== member.role ||
    (needsReviewerType(selectedRole) && selectedReviewerType !== member.reviewer_type);

  return (
    <div className="flex items-center gap-4 py-4 border-b border-app last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink truncate">{member.full_name}</p>
        <p className="text-xs text-muted-c truncate">{member.email}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <select
          value={selectedRole}
          onChange={(e) => {
            setSelectedRole(e.target.value as AppRole);
            setSaved(false);
          }}
          className="text-sm bg-surface border border-app rounded-lg px-3 py-1.5 text-ink focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
        >
          {ASSIGNABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        {needsReviewerType(selectedRole) && (
          <select
            value={selectedReviewerType ?? ""}
            onChange={(e) => {
              setSelectedReviewerType(e.target.value as ReviewerType || null);
              setSaved(false);
            }}
            className="text-sm bg-surface border border-app rounded-lg px-3 py-1.5 text-ink focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          >
            <option value="">— type —</option>
            {REVIEWER_TYPES.map((t) => (
              <option key={t} value={t}>
                {REVIEWER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={handleSave}
          disabled={loading || !changed}
          className="text-sm font-semibold py-1.5 px-4 rounded-lg transition-colors disabled:opacity-40"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          {loading ? "Saving…" : "Save"}
        </button>
      </div>
      {error && (
        <p className="text-xs text-[var(--accent)] mt-1 w-full">{error}</p>
      )}
      {saved && (
        <p className="text-xs text-green-400 mt-1 w-full">Role updated.</p>
      )}
    </div>
  );
}

function InviteCreator() {
  const [role, setRole] = useState<AppRole | "">("");
  const [reviewerType, setReviewerType] = useState<ReviewerType | "">("");
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCreate() {
    setLoading(true);
    setError(null);
    setInviteUrl(null);
    setCopied(false);
    const result = await createInviteAction(
      role || null,
      (role === "reviewer" && reviewerType) ? reviewerType : null,
      label.trim() || null
    );
    if (result.error) {
      setError(result.error);
    } else if (result.id) {
      setInviteUrl(buildInviteUrl(window.location.origin, result.id));
      setRole("");
      setReviewerType("");
      setLabel("");
    }
    setLoading(false);
  }

  async function handleCopy() {
    if (!inviteUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
      } else {
        // fallback for insecure contexts
        const el = document.createElement("textarea");
        el.value = inviteUrl;
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore; leave UI without the "Copied!" confirmation
    }
  }

  return (
    <div className="bg-surface border border-app rounded-2xl p-6 space-y-4">
      <h2 className="text-base font-semibold text-ink">Create invite link</h2>
      <div className="flex flex-wrap gap-3 items-end">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest">
            Role
          </label>
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value as AppRole | "");
              setReviewerType("");
            }}
            className="text-sm bg-surface border border-app rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          >
            <option value="">Assign later</option>
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        {role === "reviewer" && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest">
              Reviewer type
            </label>
            <select
              value={reviewerType}
              onChange={(e) => setReviewerType(e.target.value as ReviewerType | "")}
              className="text-sm bg-surface border border-app rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            >
              <option value="">— optional —</option>
              {REVIEWER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {REVIEWER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest">
            Label
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. John from Legal"
            className="text-sm bg-surface border border-app rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-1 focus:ring-[var(--accent)] w-56"
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={loading}
          className="text-sm font-semibold py-2 px-5 rounded-lg transition-colors disabled:opacity-50"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          {loading ? "Creating…" : "Create invite link"}
        </button>
      </div>
      {error && (
        <p className="text-xs text-[var(--accent)] bg-[var(--accent-soft)] border border-app px-4 py-3 rounded-xl">
          {error}
        </p>
      )}
      {inviteUrl && (
        <div className="flex items-center gap-2 mt-2">
          <input
            type="text"
            readOnly
            value={inviteUrl}
            className="flex-1 text-sm bg-surface border border-app rounded-lg px-3 py-2 text-ink font-mono select-all"
          />
          <button
            onClick={handleCopy}
            className="text-sm font-semibold py-2 px-4 rounded-lg border border-app text-ink hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
      )}
    </div>
  );
}

function InviteList({ invites }: { invites: Invite[] }) {
  const [revoking, setRevoking] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [localInvites, setLocalInvites] = useState(invites);

  async function handleRevoke(id: string) {
    setRevoking(id);
    setErrors((prev) => ({ ...prev, [id]: "" }));
    const result = await revokeInviteAction(id);
    if (result.error) {
      setErrors((prev) => ({ ...prev, [id]: result.error! }));
    } else {
      setLocalInvites((prev) => prev.filter((inv) => inv.id !== id));
    }
    setRevoking(null);
  }

  if (localInvites.length === 0) {
    return (
      <p className="text-sm text-muted-c px-1">No active invites.</p>
    );
  }

  return (
    <div className="bg-surface border border-app rounded-2xl divide-y divide-app">
      {localInvites.map((invite) => (
        <div key={invite.id} className="flex items-center gap-3 px-5 py-4">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-ink truncate">
              {describeInvite(invite.role, invite.reviewer_type)}
            </p>
            {invite.label && (
              <p className="text-xs text-muted-c truncate">{invite.label}</p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {errors[invite.id] && (
              <p className="text-xs text-[var(--accent)]">{errors[invite.id]}</p>
            )}
            <button
              onClick={() => handleRevoke(invite.id)}
              disabled={revoking === invite.id}
              className="text-xs font-semibold py-1.5 px-3 rounded-lg border border-app text-muted-c hover:text-ink hover:border-[var(--accent)] transition-colors disabled:opacity-40"
            >
              {revoking === invite.id ? "Revoking…" : "Revoke"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function TeamClient({ members, invites }: TeamClientProps) {
  return (
    <div className="space-y-10">
      {/* Members section */}
      <section>
        <h2 className="text-base font-semibold text-ink mb-5">Members</h2>
        <div className="bg-surface border border-app rounded-2xl px-5">
          {members.length === 0 ? (
            <p className="text-sm text-muted-c py-4">No members found.</p>
          ) : (
            members.map((member) => <MemberRow key={member.id} member={member} />)
          )}
        </div>
      </section>

      {/* Invite creator */}
      <section>
        <InviteCreator />
      </section>

      {/* Active invites */}
      <section>
        <h2 className="text-base font-semibold text-ink mb-5">Active invites</h2>
        <InviteList invites={invites} />
      </section>
    </div>
  );
}
