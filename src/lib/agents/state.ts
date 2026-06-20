import { Annotation } from "@langchain/langgraph";
import type { SourceChunk, EscalationReason } from "@/types";

/**
 * The graph state is the shared "blackboard" every node reads from and writes
 * to. LangGraph merges each node's partial return into this object between
 * steps. Reducers below define how concurrent/successive writes combine.
 */
export const AgentState = Annotation.Root({
  /** The user's original question. */
  question: Annotation<string>(),

  /** Prior turns, flattened to text, to give the planner conversational memory. */
  history: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  /**
   * The planner's decomposition: an ordered list of focused sub-queries to
   * retrieve against. Appended to across loops.
   */
  subQueries: Annotation<string[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),

  /** Chunks retrieved so far, de-duplicated by id in the retriever node. */
  documents: Annotation<SourceChunk[]>({
    reducer: (prev, next) => {
      const byId = new Map(prev.map((d) => [d.id, d]));
      for (const d of next) byId.set(d.id, d);
      return [...byId.values()];
    },
    default: () => [],
  }),

  /** The drafted answer from the answer node. */
  answer: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  /** Self-check confidence in [0,1]. */
  confidence: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),

  /** Self-check critique, used to decide whether to retry or escalate. */
  critique: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),

  /** Whether the run should be handed to a human. */
  escalate: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),

  escalationReason: Annotation<EscalationReason | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  /** Loop counter to bound planner→retriever→answer cycles. */
  step: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
});

export type AgentStateType = typeof AgentState.State;
