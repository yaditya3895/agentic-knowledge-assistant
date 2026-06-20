import { StateGraph, START, END } from "@langchain/langgraph";
import { AgentState, type AgentStateType } from "@/lib/agents/state";
import { plannerNode } from "@/lib/agents/nodes/planner";
import { retrieverNode } from "@/lib/agents/nodes/retriever";
import { answerNode } from "@/lib/agents/nodes/answer";
import { selfCheckNode } from "@/lib/agents/nodes/selfCheck";

/**
 * The agent workflow:
 *
 *        ┌──────────┐
 *        │ planner  │◀──────────────┐ (retry with critique)
 *        └────┬─────┘               │
 *             ▼                     │
 *        ┌──────────┐               │
 *        │retriever │──no docs──▶ escalate
 *        └────┬─────┘               │
 *             ▼                     │
 *        ┌──────────┐               │
 *        │  answer  │               │
 *        └────┬─────┘               │
 *             ▼                     │
 *        ┌──────────┐               │
 *        │self-check│──low conf─────┘ (if steps remain)
 *        └────┬─────┘
 *             │ confident          low conf & no steps left
 *             ▼                     ▼
 *            END                  escalate ──▶ END
 *
 * Confidence gating and the bounded retry loop are what make this "agentic":
 * the graph decides its own next action instead of running a fixed chain.
 */

const CONFIDENCE_THRESHOLD = Number(process.env.CONFIDENCE_THRESHOLD ?? "0.6");
const MAX_AGENT_STEPS = Number(process.env.MAX_AGENT_STEPS ?? "4");

/** Route after retrieval: escalate immediately if nothing was found. */
function afterRetrieval(state: AgentStateType): "answer" | "escalate" {
  return state.escalate ? "escalate" : "answer";
}

/**
 * Route after self-check:
 *  - confident enough        → finish
 *  - low confidence, budget  → loop back to planner to refine
 *  - low confidence, no budget → escalate to a human
 */
function afterSelfCheck(
  state: AgentStateType
): "finish" | "planner" | "escalate" {
  if (state.confidence >= CONFIDENCE_THRESHOLD) return "finish";
  if (state.step < MAX_AGENT_STEPS) return "planner";
  return "escalate";
}

/** Terminal node: mark the run for human handoff with a reason. */
async function escalateNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  return {
    escalate: true,
    escalationReason:
      state.escalationReason ??
      (state.step >= MAX_AGENT_STEPS ? "max_steps_exceeded" : "low_confidence"),
  };
}

export function buildGraph() {
  const graph = new StateGraph(AgentState)
    .addNode("planner", plannerNode)
    .addNode("retriever", retrieverNode)
    .addNode("answer", answerNode)
    .addNode("selfCheck", selfCheckNode)
    .addNode("escalate", escalateNode)
    .addEdge(START, "planner")
    .addEdge("planner", "retriever")
    .addConditionalEdges("retriever", afterRetrieval, {
      answer: "answer",
      escalate: "escalate",
    })
    .addEdge("answer", "selfCheck")
    .addConditionalEdges("selfCheck", afterSelfCheck, {
      finish: END,
      planner: "planner",
      escalate: "escalate",
    })
    .addEdge("escalate", END);

  return graph.compile();
}

/** Memoised compiled graph so we don't rebuild it on every request. */
let compiled: ReturnType<typeof buildGraph> | null = null;
export function getGraph() {
  if (!compiled) compiled = buildGraph();
  return compiled;
}
