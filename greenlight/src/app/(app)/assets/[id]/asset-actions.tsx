"use client";

import { useState } from "react";
import { approveStepAction, requestChangesAction, addCommentAction, uploadNewVersionAction } from "./actions";
import type { AssetStatus } from "@/types";
import type { StudentUploadMode } from "@/lib/approval-engine";

interface Props {
  assetId: string;
  instanceId: string | null;
  currentStep: number | null;
  currentVersionId: string | null;
  isCurrentReviewer: boolean;
  assetStatus: AssetStatus;
  submittedBy: string;
  userId: string;
  // Set only for Trilho students.
  studentMode?: StudentUploadMode | null;
}

const STUDENT_NOTICES: Partial<Record<AssetStatus, string>> = {
  in_review: "Your document is being reviewed. You can read the comments here.",
  approved: "This review is approved. The document is read-only.",
};

export default function AssetActions({
  assetId, instanceId, currentStep, currentVersionId,
  isCurrentReviewer, assetStatus, submittedBy, userId, studentMode = null,
}: Props) {
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  async function handleApprove() {
    if (!instanceId || !currentStep || !currentVersionId) return;
    setLoading("approve");
    setError(null);
    const result = await approveStepAction(assetId, instanceId, currentStep, currentVersionId, comment || null);
    if (result && "error" in result) setError(result.error);
    setLoading(null);
    setComment("");
  }

  async function handleRequestChanges() {
    if (!instanceId || !currentStep || !currentVersionId) return;
    if (!comment.trim()) { setError("A comment is required when requesting changes."); return; }
    setLoading("reject");
    setError(null);
    const result = await requestChangesAction(assetId, instanceId, currentStep, currentVersionId, comment);
    if (result && "error" in result) setError(result.error);
    setLoading(null);
    setComment("");
  }

  async function handleComment() {
    if (!currentVersionId || !comment.trim()) return;
    setLoading("comment");
    setError(null);
    const result = await addCommentAction(currentVersionId, comment);
    if (result?.error) setError(result.error);
    setLoading(null);
    setComment("");
  }

  async function handleNewVersion(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setLoading("version");
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("assetId", assetId);
    const result = await uploadNewVersionAction(fd);
    if (result?.error) setError(result.error);
    setLoading(null);
  }

  if (studentMode) {
    const notice = STUDENT_NOTICES[assetStatus];
    return (
      <div className="space-y-3">
        {error && <p className="text-sm text-[var(--accent)] bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
        {studentMode === "read_only" && notice && (
          <p className="text-sm text-muted-c bg-surface-2 px-3 py-2.5 rounded-lg">{notice}</p>
        )}
        {studentMode !== "read_only" && (
          <label className="flex items-center justify-center w-full border-2 border-dashed border-app rounded-lg p-6 cursor-pointer hover:border-[var(--border-strong)] transition-colors">
            <input type="file" className="sr-only" onChange={handleNewVersion} disabled={loading !== null} />
            <span className="text-sm text-muted-c">
              {loading === "version"
                ? "Uploading…"
                : fileName ?? (studentMode === "first" ? "Upload your document" : "Upload a new version")}
            </span>
          </label>
        )}
      </div>
    );
  }

  const isCreator = userId === submittedBy;
  const canUploadVersion = isCreator && assetStatus === "changes_requested";

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-[var(--accent)] bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={isCurrentReviewer ? "Add a comment (required for changes requested)…" : "Add a comment…"}
        className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
        rows={3}
      />

      {isCurrentReviewer && (
        <div className="flex gap-2">
          <button
            onClick={handleApprove}
            disabled={loading !== null}
            className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium py-2.5 rounded-lg transition-colors"
          >
            {loading === "approve" ? "Approving…" : "✓ Approve"}
          </button>
          <button
            onClick={handleRequestChanges}
            disabled={loading !== null}
            className="flex-1 border border-red-600 text-[var(--accent)] hover:bg-red-50 disabled:opacity-60 text-sm font-medium py-2.5 rounded-lg transition-colors"
          >
            {loading === "reject" ? "Sending…" : "Request changes"}
          </button>
        </div>
      )}

      {!isCurrentReviewer && (
        <button
          onClick={handleComment}
          disabled={loading !== null || !comment.trim()}
          className="w-full border border-app hover:bg-surface-2 disabled:opacity-50 text-ink-soft text-sm font-medium py-2.5 rounded-lg transition-colors"
        >
          {loading === "comment" ? "Posting…" : "Post comment"}
        </button>
      )}

      {canUploadVersion && (
        <div>
          <label className="flex items-center justify-center w-full border-2 border-dashed border-app rounded-lg p-4 cursor-pointer hover:border-[var(--border-strong)] transition-colors">
            <input type="file" className="sr-only" onChange={handleNewVersion} disabled={loading !== null} />
            <span className="text-sm text-muted-c">
              {loading === "version" ? "Uploading…" : fileName ?? "Upload new version"}
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
