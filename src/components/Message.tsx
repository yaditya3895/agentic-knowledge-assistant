"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "@/types";
import { Citations } from "@/components/Citations";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { FeedbackButtons } from "@/components/FeedbackButtons";

/**
 * Renders one message. User turns are compact bubbles; assistant turns show the
 * grounded answer plus confidence, citations, and feedback controls.
 */
export function Message({
  message,
  question,
  streaming,
}: {
  message: ChatMessage;
  /** The user question this answer responds to (for feedback context). */
  question?: string;
  streaming?: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-paper">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <Avatar />
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-sm border border-paper-sunken bg-paper-raised px-4 py-3 shadow-sm">
          <div
            className={`answer-prose text-[15px] text-ink ${
              streaming ? "streaming-caret" : ""
            }`}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {message.content || "…"}
            </ReactMarkdown>
          </div>

          {!streaming && message.citations && (
            <Citations citations={message.citations} />
          )}
        </div>

        {!streaming && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
            {typeof message.confidence === "number" ? (
              <ConfidenceBadge
                confidence={message.confidence}
                escalated={Boolean(message.escalated)}
              />
            ) : (
              <span />
            )}
            {message.runId && question && (
              <FeedbackButtons
                runId={message.runId}
                question={question}
                answer={message.content}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Avatar() {
  return (
    <div className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-signal text-paper">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 8V4H8" />
        <rect width="16" height="12" x="4" y="8" rx="2" />
        <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
      </svg>
    </div>
  );
}
