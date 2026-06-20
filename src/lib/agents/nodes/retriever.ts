import { semanticSearch } from "@/lib/vectorstore/pinecone";
import { recordRetrievalMetrics } from "@/lib/mlflow/client";
import type { AgentStateType } from "@/lib/agents/state";
import type { SourceChunk } from "@/types";

/**
 * RETRIEVER NODE
 * Runs semantic search for each planned sub-query against Pinecone, merges and
 * de-duplicates the results, and logs retrieval-quality signals to MLflow.
 * If nothing is retrieved at all, it flags the run for escalation.
 */
export async function retrieverNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const queries = state.subQueries.length > 0 ? state.subQueries : [state.question];

  // Retrieve for each sub-query in parallel.
  const batches = await Promise.all(queries.map((q) => semanticSearch(q)));
  const merged = dedupe(batches.flat());

  // Fire-and-forget retrieval metrics (mean score, hit count, coverage).
  void recordRetrievalMetrics({
    question: state.question,
    numQueries: queries.length,
    numChunks: merged.length,
    meanScore:
      merged.length > 0
        ? merged.reduce((s, d) => s + d.score, 0) / merged.length
        : 0,
    topScore: merged.length > 0 ? Math.max(...merged.map((d) => d.score)) : 0,
  });

  if (merged.length === 0 && state.documents.length === 0) {
    return {
      documents: [],
      escalate: true,
      escalationReason: "no_documents",
    };
  }

  return { documents: merged };
}

function dedupe(chunks: SourceChunk[]): SourceChunk[] {
  const byId = new Map<string, SourceChunk>();
  for (const c of chunks) {
    const existing = byId.get(c.id);
    if (!existing || c.score > existing.score) byId.set(c.id, c);
  }
  // Keep the strongest matches first.
  return [...byId.values()].sort((a, b) => b.score - a.score);
}
