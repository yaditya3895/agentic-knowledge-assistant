import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getChatModel } from "@/lib/llm/models";
import { PLANNER_SYSTEM } from "@/lib/agents/prompts";
import { parseJsonObject } from "@/lib/agents/nodes/json";
import type { AgentStateType } from "@/lib/agents/state";

/**
 * PLANNER NODE
 * Decomposes the question into focused sub-queries for retrieval. On later
 * loops it incorporates the self-check critique to refine the search.
 */
export async function plannerNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const model = getChatModel(0);

  const context =
    state.critique && state.step > 0
      ? `\n\nThe previous answer was insufficient. Critique to address: ${state.critique}`
      : "";

  const userMsg = [
    state.history ? `Conversation so far:\n${state.history}\n` : "",
    `Question: ${state.question}${context}`,
  ].join("\n");

  const res = await model.invoke([
    new SystemMessage(PLANNER_SYSTEM),
    new HumanMessage(userMsg),
  ]);

  const parsed = parseJsonObject<{ subQueries?: string[] }>(
    res.content.toString()
  );

  // Fall back to the raw question if planning produced nothing usable.
  let subQueries = Array.isArray(parsed?.subQueries)
    ? parsed!.subQueries.filter((q) => typeof q === "string" && q.trim())
    : [];
  if (subQueries.length === 0 && state.documents.length === 0) {
    subQueries = [state.question];
  }

  return { subQueries, step: 1 };
}
