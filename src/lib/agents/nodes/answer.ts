import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getChatModel } from "@/lib/llm/models";
import { ANSWER_SYSTEM, formatContext } from "@/lib/agents/prompts";
import type { AgentStateType } from "@/lib/agents/state";

/**
 * ANSWER NODE
 * Drafts an answer grounded strictly in the retrieved passages, with inline
 * [n] citation markers that line up with the numbered context.
 */
export async function answerNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  // A small temperature helps phrasing without loosening grounding (the
  // self-check node enforces faithfulness afterwards).
  const model = getChatModel(0.2);

  const userMsg = [
    state.history ? `Conversation so far:\n${state.history}\n` : "",
    `Question: ${state.question}`,
    ``,
    `Context passages:`,
    formatContext(state.documents),
  ].join("\n");

  const res = await model.invoke([
    new SystemMessage(ANSWER_SYSTEM),
    new HumanMessage(userMsg),
  ]);

  return { answer: res.content.toString().trim() };
}
