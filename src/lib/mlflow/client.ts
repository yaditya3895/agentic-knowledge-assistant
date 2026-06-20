/**
 * MLflow integration.
 *
 * MLflow is a Python-native service, but it exposes a REST tracking API that we
 * call directly from Node so the TypeScript app stays self-contained. We use it
 * for two things:
 *
 *   1. Prompt versioning — each release logs the active prompt templates and
 *      their PROMPT_VERSION as params (see scripts/evaluate.ts and
 *      mlflow/log_metrics.py for the richer Python-side logging).
 *   2. Retrieval-quality metrics — the retriever node streams per-query signals
 *      (chunk count, mean/top similarity) so retrieval quality can be tracked
 *      release over release.
 *
 * If MLFLOW_TRACKING_URI is unset or the server is unreachable, all calls
 * degrade to no-ops with a warning so local development never breaks.
 */

const TRACKING_URI = process.env.MLFLOW_TRACKING_URI;
const EXPERIMENT = process.env.MLFLOW_EXPERIMENT ?? "knowledge-assistant-eval";

let experimentId: string | null = null;
let warnedOnce = false;

function enabled(): boolean {
  // We only support the plain HTTP tracking server from Node. Databricks-hosted
  // MLflow is handled by the Python sidecar (mlflow/log_metrics.py).
  return Boolean(TRACKING_URI && TRACKING_URI.startsWith("http"));
}

async function api<T>(path: string, body: unknown): Promise<T | null> {
  if (!enabled()) return null;
  try {
    const res = await fetch(`${TRACKING_URI}/api/2.0/mlflow${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`MLflow ${path} → ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (!warnedOnce) {
      warnedOnce = true;
      console.warn(`[mlflow] disabled (${(err as Error).message})`);
    }
    return null;
  }
}

async function getExperimentId(): Promise<string | null> {
  if (experimentId) return experimentId;
  // Try to fetch, then create if missing.
  const got = await api<{ experiment?: { experiment_id: string } }>(
    "/experiments/get-by-name",
    { experiment_name: EXPERIMENT }
  );
  if (got?.experiment) return (experimentId = got.experiment.experiment_id);

  const created = await api<{ experiment_id: string }>(
    "/experiments/create",
    { name: EXPERIMENT }
  );
  return created ? (experimentId = created.experiment_id) : null;
}

export interface RetrievalMetrics {
  question: string;
  numQueries: number;
  numChunks: number;
  meanScore: number;
  topScore: number;
}

/**
 * Logs one retrieval event as a short-lived MLflow run. Non-blocking: the
 * retriever node calls this with `void`, so a slow/absent MLflow never delays
 * the user's answer.
 */
export async function recordRetrievalMetrics(
  m: RetrievalMetrics
): Promise<void> {
  if (!enabled()) return;
  const expId = await getExperimentId();
  if (!expId) return;

  const run = await api<{ run: { info: { run_id: string } } }>(
    "/runs/create",
    {
      experiment_id: expId,
      start_time: Date.now(),
      tags: [
        { key: "type", value: "retrieval" },
        { key: "question", value: m.question.slice(0, 250) },
      ],
    }
  );
  const runId = run?.run.info.run_id;
  if (!runId) return;

  const ts = Date.now();
  await api("/runs/log-batch", {
    run_id: runId,
    metrics: [
      { key: "num_queries", value: m.numQueries, timestamp: ts, step: 0 },
      { key: "num_chunks", value: m.numChunks, timestamp: ts, step: 0 },
      { key: "mean_score", value: m.meanScore, timestamp: ts, step: 0 },
      { key: "top_score", value: m.topScore, timestamp: ts, step: 0 },
    ],
  });

  await api("/runs/update", {
    run_id: runId,
    status: "FINISHED",
    end_time: Date.now(),
  });
}
