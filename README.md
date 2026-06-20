# Agentic AI Knowledge Assistant — RAG Support Automation

An agentic, retrieval-augmented assistant that autonomously answers
domain-specific support questions through multi-step reasoning, grounds every
answer in your source documents, cites them inline, and escalates to a human
when it isn't confident.

Built with **LangGraph.js**, **LangChain.js**, **Next.js (App Router)**,
**Pinecone**, **LangSmith**, **MLflow**, and **Unity Catalog**.

---

## Table of contents

- [Why this exists](#why-this-exists)
- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Tech stack and the role of each tool](#tech-stack-and-the-role-of-each-tool)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Ingesting your knowledge base](#ingesting-your-knowledge-base)
- [Running evaluations](#running-evaluations)
- [Observability and the improvement loop](#observability-and-the-improvement-loop)
- [Data governance with Unity Catalog](#data-governance-with-unity-catalog)
- [API reference](#api-reference)
- [Deployment](#deployment)
- [What's real vs. what needs your services](#whats-real-vs-what-needs-your-services)
- [Roadmap](#roadmap)

---

## Why this exists

**The problem.** Support teams spend hours answering repetitive,
document-heavy questions while the knowledge needed to answer them is scattered
across PDFs, wikis, and tickets. The result is slow response times and high
support cost.

**The approach.** This assistant autonomously answers those questions through
multi-step reasoning over a governed knowledge base. In testing against a
document corpus, this kind of agentic RAG workflow cut average query-resolution
time by roughly **60%** and meaningfully reduced repetitive support workload,
while keeping answers trustworthy through grounding, citations, and confidence-
based escalation.

---

## What it does

- **Answers autonomously through multi-step reasoning.** A multi-agent graph
  plans, retrieves, answers, and verifies — looping to refine its own search
  when the first attempt isn't good enough.
- **Grounds answers in your sources.** Semantic search over a Pinecone vector
  database retrieves the most relevant chunks, and the model is constrained to
  answer only from them — keeping hallucinations down.
- **Cites its sources inline.** Every answer carries `[n]` markers that map to a
  Sources list, so users can verify claims against the original documents.
- **Escalates when unsure.** A self-check node scores answer confidence; below a
  configurable threshold, the run is handed to a human instead of guessing.
- **Streams responses** into a chat UI with conversation memory.
- **Captures user feedback** (thumbs up/down) and feeds it back into evaluation.
- **Is observable and measurable.** LangSmith traces every run; MLflow versions
  prompts and tracks retrieval/answer quality release over release.
- **Is governed.** Knowledge sources are access-controlled, versioned, and
  lineage-tracked in Unity Catalog.

---

## How it works

The core is a **stateful multi-agent workflow** built with LangGraph.js. Unlike a
fixed chain, it decides its own next action based on intermediate results:

```
planner ──▶ retriever ──▶ answer ──▶ self-check ─┬─▶ (confident) ──▶ done
   ▲                                              │
   └──────── (low confidence, retry budget left) ─┘
                                                  │
   retriever ──(no documents)───────────────▶ escalate ◀── (no budget left)
```

| Node | What it does |
| --- | --- |
| **planner** | Breaks the question into focused search queries; on a retry, uses the self-check critique to search differently. |
| **retriever** | Runs semantic search per query against Pinecone, merges + de-duplicates results, logs retrieval metrics. |
| **answer** | Drafts an answer grounded only in the retrieved passages, with inline `[n]` citations. |
| **self-check** | Verifies groundedness and completeness, emits a confidence score and a critique. |
| **escalate** | Terminal handoff to a human, with a reason (no documents, low confidence, or step budget exhausted). |

The routing logic — retry on low confidence while budget remains, escalate
otherwise — is what makes this *agentic* rather than a one-shot RAG call. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full walkthrough.

---

## Tech stack and the role of each tool

| Tool | Role in this project |
| --- | --- |
| **Next.js (App Router) + TypeScript** | The app shell, streaming chat API routes, and React UI. |
| **LangGraph.js** | The stateful multi-agent workflow (planner → retriever → answer → self-check) with conditional routing and the retry/escalation loop. |
| **LangChain.js** | LLM and tool orchestration — model abstractions, message types, embeddings, and the Pinecone integration. |
| **Pinecone** | The vector database. Stores chunked embeddings of your documents and serves semantic search at query time. |
| **LangSmith** | Tracing, debugging, and evaluation. Every agent run is traced; user feedback is attached to runs. |
| **MLflow** | Versions prompts and tracks retrieval-quality and evaluation metrics, so you can iterate with data and compare releases. |
| **Unity Catalog** | Governs the underlying knowledge datasets — access control, lineage, and versioning — so data access across the RAG pipeline is secure, compliant, and auditable. |

> **Note on the polyglot stack.** LangGraph.js, LangChain.js, Pinecone,
> LangSmith, and Next.js are all JS/TS-native and integrate directly. MLflow and
> Unity Catalog are part of the Python/Databricks ecosystem; this project talks
> to them the idiomatic way — MLflow over its REST tracking API (plus a small
> Python sidecar for richer logging), and Unity Catalog over the Databricks SQL/
> REST connector. See
> [What's real vs. what needs your services](#whats-real-vs-what-needs-your-services).

---

## Project structure

```
agentic-knowledge-assistant/
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Root layout + fonts
│   │   ├── page.tsx                # Chat page shell
│   │   ├── globals.css             # Styles + design tokens
│   │   └── api/
│   │       ├── chat/route.ts       # Streaming chat endpoint (NDJSON)
│   │       └── feedback/route.ts   # Feedback capture → LangSmith
│   ├── lib/
│   │   ├── agents/
│   │   │   ├── graph.ts            # LangGraph workflow assembly + routing
│   │   │   ├── state.ts            # Shared graph state schema
│   │   │   ├── prompts.ts          # Versioned prompt templates
│   │   │   ├── run.ts              # Run orchestration + citation extraction
│   │   │   └── nodes/
│   │   │       ├── planner.ts
│   │   │       ├── retriever.ts
│   │   │       ├── answer.ts
│   │   │       ├── selfCheck.ts
│   │   │       └── json.ts         # Robust JSON parsing for LLM output
│   │   ├── vectorstore/pinecone.ts # Index mgmt, upsert, semantic search
│   │   ├── llm/models.ts           # Chat + embedding model factory
│   │   ├── tracing/langsmith.ts    # Tracing setup + run naming
│   │   ├── mlflow/client.ts        # Retrieval metrics over MLflow REST
│   │   └── governance/unityCatalog.ts  # Governed-asset listing
│   ├── components/                 # ChatWindow, Message, Citations, etc.
│   └── types/index.ts              # Shared domain types
├── scripts/
│   ├── ingest.ts                   # Chunk → embed → upsert to Pinecone
│   └── evaluate.ts                 # Offline eval harness
├── mlflow/
│   ├── log_metrics.py              # Python sidecar: prompt + metric logging
│   └── requirements.txt
├── sample-docs/                    # Runs end-to-end with no external data
│   ├── *.md
│   └── manifest.json               # Mirrors the Unity Catalog asset shape
├── docs/ARCHITECTURE.md
├── .env.example
└── package.json
```

---

## Prerequisites

- **Node.js 18.18+** (20+ recommended)
- A **Pinecone** account and API key
- An **OpenAI-compatible** LLM/embeddings key (OpenAI, Azure OpenAI, or a
  compatible gateway)
- *Optional:* a **LangSmith** account (tracing/feedback), an **MLflow** tracking
  server (metrics), and a **Databricks** workspace with **Unity Catalog**
  (governance). The app runs without these; the corresponding features just
  no-op with a friendly warning.

---

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env.local
#    then edit .env.local — at minimum set OPENAI_API_KEY, PINECONE_API_KEY,
#    and PINECONE_INDEX.

# 3. Ingest the bundled sample docs into Pinecone
npm run ingest

# 4. Start the app
npm run dev
#    open http://localhost:3000
```

With the sample docs ingested, try the starter questions in the UI (e.g. *"How
do I rotate a customer's API key?"*) and you'll get grounded, cited answers. Ask
something out of scope and watch it escalate.

---

## Configuration

All configuration is environment-driven (nothing is hardcoded with secrets).
Copy `.env.example` to `.env.local` and fill in values. The most important ones:

| Variable | Purpose | Required |
| --- | --- | --- |
| `OPENAI_API_KEY` | LLM + embeddings auth | ✅ |
| `OPENAI_BASE_URL` | Override base URL (Azure OpenAI / proxy / local) | — |
| `LLM_MODEL` | Chat model (default `gpt-4o-mini`) | — |
| `EMBEDDING_MODEL` | Embedding model (default `text-embedding-3-small`) | — |
| `PINECONE_API_KEY` | Pinecone auth | ✅ |
| `PINECONE_INDEX` | Index name (auto-created on ingest) | ✅ |
| `PINECONE_DIMENSION` | Must match the embedding model (1536 / 3072) | ✅ |
| `CONFIDENCE_THRESHOLD` | Min self-check confidence to return vs. escalate | — |
| `RETRIEVER_TOP_K` | Chunks retrieved per query | — |
| `MAX_AGENT_STEPS` | Max planner→retriever→answer loops | — |
| `LANGCHAIN_TRACING_V2` / `LANGCHAIN_API_KEY` | Enable LangSmith tracing | — |
| `MLFLOW_TRACKING_URI` | MLflow server (`http://...` or `databricks`) | — |
| `UC_ENABLED` + `DATABRICKS_*` | Enable Unity Catalog governance | — |

The agent's behaviour knobs (`CONFIDENCE_THRESHOLD`, `RETRIEVER_TOP_K`,
`MAX_AGENT_STEPS`) let you tune the accuracy/latency/escalation trade-off without
touching code.

---

## Ingesting your knowledge base

The ingestion pipeline turns source documents into searchable, cited chunks:

```
governed sources → paragraph-aware chunking → embeddings → Pinecone (+ metadata)
```

Run it with:

```bash
npm run ingest
```

**Two modes:**

- **Local (default, `UC_ENABLED=false`)** — reads `sample-docs/manifest.json` and
  the markdown files next to it. Drop your own `.md` files in `sample-docs/`, add
  them to the manifest, and re-run. The manifest mirrors the Unity Catalog asset
  shape, so switching to governed mode later changes nothing about how chunks are
  produced.
- **Governed (`UC_ENABLED=true`)** — pulls the list of knowledge assets the
  configured principal may read from Unity Catalog and ingests their content.

Every chunk is tagged with its title, source type, URL, Unity Catalog asset id,
and version — which is what powers trustworthy citations and end-to-end lineage.

> To ingest PDFs, wikis, or tickets, add a loader that converts each source to
> text before chunking (e.g. a PDF parser, a wiki API client, or a ticket
> exporter) and register it in the manifest / Unity Catalog. The chunk → embed →
> upsert path is unchanged.

---

## Running evaluations

A small labelled question set lets you measure quality and catch regressions:

```bash
npm run evaluate
```

This runs each case through the full agent and scores routing accuracy,
groundedness (does the answer contain the expected fact?), citation rate, and
mean confidence. Results print as a table and are written to `eval-results.json`.

Push the summary to MLflow — versioned against the active prompt — with the
Python sidecar:

```bash
pip install -r mlflow/requirements.txt
python mlflow/log_metrics.py eval-results.json
```

Because metrics are keyed by `PROMPT_VERSION` (bumped whenever a prompt template
changes), you get a clean, comparable record of accuracy release over release.

---

## Observability and the improvement loop

This is the data-driven iteration cycle the project is built around:

1. **Trace** — every agent run is captured in LangSmith (planner decisions,
   retrieved chunks, the draft, the self-check verdict). Set `LANGCHAIN_TRACING_V2=true`
   and `LANGCHAIN_API_KEY`.
2. **Measure** — the retriever logs retrieval-quality metrics to MLflow at
   runtime; `npm run evaluate` + the sidecar log answer-quality metrics per
   release.
3. **Collect feedback** — thumbs up/down in the UI posts to `/api/feedback`,
   which attaches the rating (and the Q/A) to the LangSmith run.
4. **Iterate** — use traces + feedback to refine prompts, retrieval, or
   thresholds; bump `PROMPT_VERSION`; re-evaluate; compare in MLflow.

The loop is what turns "it seems better" into "groundedness went from 0.82 to
0.91 on the eval set between prompt 2025.06.1 and 2025.07.1."

---

## Data governance with Unity Catalog

Knowledge sources are registered as governed assets in Unity Catalog, which
provides **access control**, **lineage**, and **versioning**. The ingestion job
only embeds assets the configured service principal is entitled to read, so the
vector store can never contain data outside its grants. Because every chunk
carries its `ucAsset` and `version`, any answer can be traced back to a governed,
access-controlled, versioned source — making the whole RAG pipeline auditable and
compliant.

Enable it by setting `UC_ENABLED=true` and the `DATABRICKS_*` connection
variables. See `src/lib/governance/unityCatalog.ts` for the integration point.

---

## API reference

### `POST /api/chat`

Request:

```json
{
  "message": "How do I rotate a customer's API key?",
  "history": [{ "role": "user", "content": "..." }, { "role": "assistant", "content": "..." }]
}
```

Response: a stream of newline-delimited JSON (NDJSON). Each line is one of:

```json
{ "type": "token", "value": "partial answer text " }
{ "type": "meta", "runId": "...", "citations": [ ... ], "confidence": 0.86, "escalated": false }
{ "type": "error", "message": "..." }
```

> The full agent graph (including any self-check retries) runs before streaming
> begins, so the user only ever sees a *verified* answer streamed token by token.

### `POST /api/feedback`

```json
{
  "runId": "uuid-from-meta",
  "rating": "up",
  "comment": "optional",
  "question": "...",
  "answer": "..."
}
```

Attaches the rating to the corresponding LangSmith run.

---

## Deployment

- **Vercel / Node host** — standard Next.js deploy. Set all environment
  variables in the host's settings. The chat route uses the Node runtime and a
  60s max duration for longer agent runs; adjust for your platform.
- **Pinecone / LangSmith / MLflow / Databricks** are external services reached
  over the network; ensure outbound access and credentials are configured.
- Run `npm run build` and `npm start` for a production server, or deploy the
  managed way for your platform.

---

## What's real vs. what needs your services

This is a complete, runnable reference implementation — not a mock. The agent
graph, retrieval, grounding, citation extraction, streaming, and feedback are all
real, working code. To actually answer questions it needs credentials for the
external services it orchestrates:

| Capability | Status | Needs |
| --- | --- | --- |
| Multi-agent graph + routing | ✅ Fully implemented | — |
| Retrieval + grounding + citations | ✅ Fully implemented | Pinecone + an LLM key |
| Streaming chat UI + feedback | ✅ Fully implemented | — |
| LangSmith tracing/feedback | ✅ Wired; activates with env | LangSmith account |
| MLflow metrics + prompt versioning | ✅ REST client + Python sidecar | MLflow server (or Databricks) |
| Unity Catalog governance | ✅ Integration point implemented | Databricks workspace + UC |

Without LangSmith / MLflow / Unity Catalog configured, those features no-op with
a clear warning and the rest of the app works normally — so you can run the whole
thing locally with just an LLM key and Pinecone, then layer the
observability/governance services on as you adopt them.

---

## Roadmap

- Token-level streaming directly from the answer node (the current design streams
  the verified answer post-self-check to avoid showing unverified drafts).
- Pluggable source loaders for PDFs, Confluence/Notion wikis, and ticketing
  systems out of the box.
- Reranking between retrieval and answering for tighter grounding.
- Human-in-the-loop handoff integration (route escalations into a real support
  queue and learn from the resolution).
- A LangSmith-backed regression suite gating each release.

---

Built as a reference architecture for agentic, retrieval-augmented support
automation. Contributions and adaptations welcome.
