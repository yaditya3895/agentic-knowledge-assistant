"use client";

import { useState } from "react";
import type { FeedbackPayload } from "@/types";

/**
 * Thumbs up/down capture for an answer. Posts to /api/feedback, which attaches
 * the rating to the LangSmith run so it feeds the evaluation/improvement loop.
 */
export function FeedbackButtons({
  runId,
  question,
  answer,
}: {
  runId: string;
  question: string;
  answer: string;
}) {
  const [sent, setSent] = useState<"up" | "down" | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(rating: "up" | "down") {
    if (busy || sent) return;
    setBusy(true);
    const payload: FeedbackPayload = { runId, rating, question, answer };
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setSent(rating);
    } catch {
      // Soft-fail: feedback is best-effort and shouldn't interrupt the user.
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <span className="text-xs text-ink-muted">
        Thanks — feedback recorded.
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <span className="mr-1 text-xs text-ink-muted">Was this helpful?</span>
      <IconButton label="Helpful" onClick={() => send("up")} disabled={busy}>
        <ThumbUp />
      </IconButton>
      <IconButton label="Not helpful" onClick={() => send("down")} disabled={busy}>
        <ThumbDown />
      </IconButton>
    </div>
  );
}

function IconButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-signal disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function ThumbUp() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

function ThumbDown() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </svg>
  );
}
