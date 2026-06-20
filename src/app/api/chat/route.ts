import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { runAssistant } from "@/lib/agents/run";
import type { ChatMessage } from "@/types";

export const runtime = "nodejs";
// This route runs the full agent graph; give it room beyond the default.
export const maxDuration = 60;

/**
 * POST /api/chat
 *
 * Body: { message: string, history: ChatMessage[] }
 *
 * Streams the response as newline-delimited JSON (NDJSON). Each line is one of:
 *   { "type": "token", "value": "..." }            // a slice of the answer
 *   { "type": "meta",  "citations": [...], ... }   // final metadata
 *   { "type": "error", "message": "..." }
 *
 * Note on streaming + self-check: because the self-check node can trigger a
 * retry that changes the answer, we run the graph to completion first and then
 * stream the *verified* answer. This preserves the typewriter UX without ever
 * showing the user an unverified draft.
 */
export async function POST(req: NextRequest) {
  let body: { message?: string; history?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const message = body.message?.trim();
  if (!message) return json({ error: "message is required" }, 400);

  const history = flattenHistory(body.history ?? []);
  const runId = randomUUID();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (obj: unknown) =>
        controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));

      try {
        const result = await runAssistant(message, history);

        // Stream the verified answer in small chunks for a typewriter effect.
        for (const chunk of chunkText(result.answer)) {
          send({ type: "token", value: chunk });
          // Tiny delay keeps the UI smooth without being noticeably slow.
          await sleep(12);
        }

        send({
          type: "meta",
          runId,
          citations: result.citations,
          confidence: result.confidence,
          escalated: result.escalated,
          escalationReason: result.escalationReason,
        });
      } catch (err) {
        console.error("[/api/chat] error:", err);
        send({
          type: "error",
          message:
            "Something went wrong while answering. Please try again, or contact support if it persists.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

/** Flatten prior turns into the plain-text memory the planner expects. */
function flattenHistory(history: ChatMessage[]): string {
  return history
    .slice(-8) // bound the window so prompts stay small
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");
}

/** Split into ~3-word chunks so streaming feels natural but isn't chatty. */
function chunkText(text: string): string[] {
  const tokens = text.match(/\S+\s*/g) ?? [text];
  const chunks: string[] = [];
  for (let i = 0; i < tokens.length; i += 3) {
    chunks.push(tokens.slice(i, i + 3).join(""));
  }
  return chunks;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
