# Architecture

This document explains how a question becomes a grounded, cited answer, and how
each part of the stack fits together.

## The agent graph

The assistant is a **stateful multi-agent workflow** built with LangGraph.js.
Rather than a fixed prompt chain, it's a graph that decides its own next action
based on intermediate results.

```
                       ┌──────────┐
        ┌─────────────▶│ planner  │
        │              └────┬─────┘
        │ retry with        │ sub-queries
        │ critique          ▼
        │              ┌──────────┐   no documents
        │              │retriever │──────────────┐
        │              └────┬─────┘              │
        │                   │ chunks             │
        │                   ▼                    │
        │              ┌──────────┐              │
        │              │  answer  │              │
        │              └────┬─────┘              │
        │                   │ draft + citations  │
        │                   ▼                    │
        │              ┌──────────┐              ▼
        └──────────────│self-check│──────▶  ┌─────────┐
          low conf     └────┬─────┘ low conf │escalate │
          (budget left)     │       (no      └────┬────┘
                            │ high  budget)       │
                            ▼ conf                ▼
                           END  ◀─────────────────┘
```

### Nodes

| Node | Responsibility | Key file |
| --- | --- | --- |
| **planner** | Decomposes the question into focused search queries; on retries, folds in the self-check critique to search differently. | `src/lib/agents/nodes/planner.ts` |
| **retriever** | Runs semantic search per sub-query against Pinecone, de-duplicates, and logs retrieval metrics to MLflow. | `src/lib/agents/nodes/retriever.ts` |
| **answer** | Drafts an answer grounded strictly in retrieved passages, with inline `[n]` citation markers. | `src/lib/agents/nodes/answer.ts` |
| **self-check** | Verifies groundedness + completeness and emits a confidence score and critique. | `src/lib/agents/nodes/selfCheck.ts` |
| **escalate** | Terminal node that flags the run for human handoff with a reason. | `src/lib/agents/graph.ts` |

### Routing (what makes it "agentic")

Two conditional edges drive the behaviour:

- **After retrieval** — if nothing was found, skip answering and escalate.
- **After self-check** — if confidence ≥ `CONFIDENCE_THRESHOLD`, finish. If it's
  below threshold and there's still step budget (`MAX_AGENT_STEPS`), loop back to
  the planner with the critique to try a better search. If budget is exhausted,
  escalate to a human.

The shared state (`src/lib/agents/state.ts`) is the blackboard each node reads
and writes; reducers define how successive writes merge (e.g. documents are
de-duplicated by id, sub-queries are appended, the step counter increments).

## Retrieval & grounding

1. At ingest time, governed source documents are chunked (paragraph-aware, with
   overlap), embedded, and upserted into Pinecone with provenance metadata.
2. At query time, the retriever embeds each sub-query and pulls the top-`k`
   chunks by cosine similarity.
3. The answer node is instructed to use **only** the retrieved passages and to
   cite them. The self-check node independently verifies that constraint.
4. Citations shown to the user are derived from the `[n]` markers the model
   actually used, mapped back to source metadata — so the UI only shows sources
   that were genuinely referenced.

This grounding + verification loop is what keeps hallucinations down: an answer
that isn't supported by the sources scores low on self-check and never reaches
the user unverified.

## Observability & iteration

- **LangSmith** traces every run automatically (set the `LANGCHAIN_*` env vars).
  Each run is named by its question, and user feedback is attached to the run id.
- **MLflow** tracks retrieval-quality metrics at runtime (via REST) and
  evaluation metrics at release time (via the Python sidecar), keyed by
  `PROMPT_VERSION`. Prompts are versioned as artifacts so any metric can be
  traced to the exact prompt that produced it.
- **Feedback loop**: thumbs up/down from the UI → `/api/feedback` → LangSmith
  feedback → evaluation dataset → measured improvement in the next release.

## Governance

Knowledge sources are registered as governed assets in **Unity Catalog**. The
ingestion job only embeds assets the configured principal is entitled to read,
and every chunk carries its `ucAsset` and `version`. The result is an auditable
chain from any answer back to a governed, access-controlled, versioned source.

When `UC_ENABLED=false`, ingestion reads a local manifest that mirrors the UC
asset shape, so the pipeline behaves identically with or without Databricks.

## Request lifecycle (end to end)

1. UI posts `{ message, history }` to `POST /api/chat`.
2. The route flattens history into planner memory and invokes the graph.
3. The graph runs planner → retriever → answer → self-check, looping or
   escalating as needed.
4. The verified answer is streamed back as NDJSON tokens, followed by a `meta`
   event carrying citations, confidence, and escalation status.
5. The UI renders the answer with a confidence badge, sources, and feedback
   controls. Feedback posts to `/api/feedback` and closes the loop.
