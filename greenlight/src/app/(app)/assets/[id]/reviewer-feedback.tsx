import type { ReviewerFeedbackItem } from "@/types";

export default function ReviewerFeedback({ items }: { items: ReviewerFeedbackItem[] | null }) {
  if (items === null) return null;

  return (
    <section className="mb-6">
      <h3 className="text-sm font-semibold text-ink mb-3">Feedback from reviewers</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-c">No feedback from reviewers yet.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="border border-app rounded-lg px-4 py-3">
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-ink">{item.stepName}</p>
                <span
                  className={`text-xs px-2 py-0.5 rounded ${
                    item.decision === "approved" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                  }`}
                >
                  {item.decisionLabel}
                </span>
              </div>
              {item.comment && <p className="text-sm text-ink-soft mt-1 whitespace-pre-wrap">{item.comment}</p>}
              <p className="text-xs text-muted-c mt-1">
                {new Date(item.decidedAt).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
