import { getGraph } from "@/lib/agents/graph";
import { initTracing, runName } from "@/lib/tracing/langsmith";
import type { Citation, SourceChunk, EscalationReason } from "@/types";

initTracing();

export interface AssistantResult {
  answer: string;
  citations: Citation[];
  confidence: number;
  escalated: boolean;
  escalationReason: EscalationReason | null;
  documents: SourceChunk[];
}

/**
 * Executes the agent graph for one user turn and shapes the final state into a
 * UI-friendly result, including resolved citations.
 */
export async function runAssistant(
  question: string,
  history = ""
): Promise<AssistantResult> {
  const graph = getGraph();

  const final = await graph.invoke(
    { question, history },
    {
      // Surfaces this run as a named trace in LangSmith.
      runName: runName(question),
      recursionLimit: 25,
    }
  );

  const citations = extractCitations(final.answer, final.documents);

  // If we escalated, present a consistent handoff message regardless of where
  // in the graph the decision was made.
  const escalated = Boolean(final.escalate);
  const answer = escalated
    ? buildEscalationMessage(final.escalationReason ?? "low_confidence", final.answer)
    : final.answer;

  return {
    answer,
    citations,
    confidence: final.confidence ?? 0,
    escalated,
    escalationReason: final.escalationReason ?? null,
    documents: final.documents ?? [],
  };
}

/**
 * Maps the [n] markers the model actually used in its answer back to source
 * documents, so we only surface citations that were genuinely referenced.
 */
function extractCitations(answer: string, documents: SourceChunk[]): Citation[] {
  if (!answer || documents.length === 0) return [];

  const used = new Set<number>();
  for (const m of answer.matchAll(/\[(\d{1,2})\]/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= documents.length) used.add(n);
  }

  return [...used]
    .sort((a, b) => a - b)
    .map((marker) => {
      const doc = documents[marker - 1];
      return {
        marker,
        title: doc.metadata.title,
        url: doc.metadata.url,
        locator: doc.metadata.locator,
        sourceType: doc.metadata.sourceType,
      };
    });
}

function buildEscalationMessage(
  reason: EscalationReason,
  draft: string
): string {
  const reasons: Record<EscalationReason, string> = {
    no_documents:
      "I couldn't find anything in the knowledge base that covers this.",
    low_confidence:
      "I wasn't confident enough in an answer to be sure it's correct.",
    max_steps_exceeded:
      "I researched this from a few angles but couldn't reach a confident answer.",
    self_check_failed:
      "My answer didn't pass verification against the source material.",
  };

  const preface = `**Escalated to a human teammate.** ${reasons[reason]} I've routed your question to support so someone can follow up.`;

  // Include the best-effort draft as context when one exists.
  return draft
    ? `${preface}\n\n---\n\n_Here's my best partial understanding while you wait:_\n\n${draft}`
    : preface;
}
