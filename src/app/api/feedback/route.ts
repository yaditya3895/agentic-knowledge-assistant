import { NextRequest } from "next/server";
import { Client } from "langsmith";
import type { FeedbackPayload } from "@/types";

export const runtime = "nodejs";

/**
 * POST /api/feedback
 *
 * Captures a thumbs up/down (plus optional comment) against a specific agent
 * run. Feedback is attached to the LangSmith run so it shows up next to the
 * trace and feeds the evaluation dataset that drives release-over-release
 * improvement. When LangSmith isn't configured, feedback is logged locally so
 * nothing is lost in development.
 */
export async function POST(req: NextRequest) {
  let payload: FeedbackPayload;
  try {
    payload = (await req.json()) as FeedbackPayload;
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!payload.runId || (payload.rating !== "up" && payload.rating !== "down")) {
    return json({ error: "runId and rating ('up'|'down') are required" }, 400);
  }

  const score = payload.rating === "up" ? 1 : 0;

  if (process.env.LANGCHAIN_API_KEY) {
    try {
      const client = new Client();
      await client.createFeedback(payload.runId, "user_rating", {
        score,
        comment: payload.comment,
        // Persist the Q/A so the feedback record is self-contained for review.
        sourceInfo: {
          question: payload.question,
          answer: payload.answer,
        },
      });
    } catch (err) {
      // Don't fail the user's action if LangSmith write fails.
      console.warn("[/api/feedback] LangSmith write failed:", err);
    }
  } else {
    console.info(
      `[feedback] run=${payload.runId} rating=${payload.rating} comment=${
        payload.comment ?? ""
      }`
    );
  }

  return json({ ok: true });
}

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
