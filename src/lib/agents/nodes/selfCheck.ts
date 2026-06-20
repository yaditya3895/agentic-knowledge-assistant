import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getChatModel } from "@/lib/llm/models";
import { SELF_CHECK_SYSTEM, formatContext } from "@/lib/agents/prompts";
import { parseJsonObject } from "@/lib/agents/nodes/json";
import type { AgentStateType } from "@/lib/agents/state";

interface SelfCheckResult {
  confidence?: number;
  grounded?: boolean;
  critique?: string;
  followupQuery?: string;
}

/**
 * SELF-CHECK NODE
 * Verifies the drafted answer is grounded and complete, producing a confidence
 * score. The routing function (see graph.ts) uses this score to decide whether
 * to return the answer, loop back to the planner with a critique, or escalate.
 */
export async function selfCheckNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const model = getChatModel(0);

  const userMsg = [
    `Question: ${state.question}`,
    ``,
    `Context passages:`,
    formatContext(state.documents),
    ``,
    `Drafted answer:`,
    state.answer,
  ].join("\n");

  const res = await model.invoke([
    new SystemMessage(SELF_CHECK_SYSTEM),
    new HumanMessage(userMsg),
  ]);

  const parsed = parseJsonObject<SelfCheckResult>(res.content.toString());

  // If verification itself fails to parse, treat it as low confidence so the
  // run errs toward human escalation rather than shipping an unverified answer.
  const confidence = clamp01(parsed?.confidence ?? 0);
  const critique = parsed?.followupQuery || parsed?.critique || "";

  return {
    confidence,
    critique,
  };
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}
