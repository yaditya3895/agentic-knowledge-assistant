/**
 * Offline evaluation harness.
 *
 * Run with:  npm run evaluate
 *
 * Runs a small labelled question set through the full agent and scores:
 *   - answered:       did it return an answer (vs escalate)?
 *   - grounded_hit:   does the answer contain the expected key fact?
 *   - cited:          did it surface at least one source?
 *   - confidence:     the self-check score
 *   - correct_route:  did it escalate exactly when it should have?
 *
 * Results are printed as a table and written to eval-results.json. The Python
 * sidecar (mlflow/log_metrics.py) can then push the summary to MLflow so you
 * can compare accuracy and retrieval quality release over release, attributed
 * to the current PROMPT_VERSION.
 */
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { runAssistant } from "@/lib/agents/run";
import { PROMPT_VERSION } from "@/lib/agents/prompts";

interface EvalCase {
  question: string;
  /** A phrase that a correct, grounded answer should contain. */
  expects?: string;
  /** True if the assistant *should* escalate (e.g. out-of-scope). */
  shouldEscalate?: boolean;
}

const DATASET: EvalCase[] = [
  {
    question: "How do I rotate a customer's API key?",
    expects: "grace period",
  },
  {
    question: "Can I get a refund on an annual plan after 40 days?",
    expects: "non-refundable",
  },
  {
    question: "My webhook is returning 401 — what should I check?",
    expects: "signing secret",
  },
  {
    question: "What is the air-speed velocity of an unladen swallow?",
    shouldEscalate: true,
  },
];

interface Scored {
  question: string;
  answered: boolean;
  grounded_hit: boolean;
  cited: boolean;
  confidence: number;
  correct_route: boolean;
  escalated: boolean;
}

async function score(c: EvalCase): Promise<Scored> {
  const r = await runAssistant(c.question);
  const answered = !r.escalated;
  const text = r.answer.toLowerCase();
  const grounded_hit = c.expects
    ? text.includes(c.expects.toLowerCase())
    : !r.escalated;
  const correct_route = c.shouldEscalate ? r.escalated : !r.escalated;

  return {
    question: c.question,
    answered,
    grounded_hit,
    cited: r.citations.length > 0,
    confidence: Number(r.confidence.toFixed(2)),
    correct_route,
    escalated: r.escalated,
  };
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

async function main() {
  console.log(`Evaluating prompt version ${PROMPT_VERSION} on ${DATASET.length} cases…\n`);

  const results: Scored[] = [];
  for (const c of DATASET) {
    const s = await score(c);
    results.push(s);
    const ok = s.correct_route && (s.escalated || s.grounded_hit) ? "✓" : "✗";
    console.log(
      `${ok}  ${s.question}\n     route=${s.correct_route ? "ok" : "WRONG"} grounded=${s.grounded_hit} cited=${s.cited} conf=${s.confidence}\n`
    );
  }

  const summary = {
    promptVersion: PROMPT_VERSION,
    timestamp: new Date().toISOString(),
    n: results.length,
    accuracy_routing: mean(results.map((r) => (r.correct_route ? 1 : 0))),
    groundedness: mean(
      results.filter((r) => !r.escalated).map((r) => (r.grounded_hit ? 1 : 0))
    ),
    citation_rate: mean(
      results.filter((r) => !r.escalated).map((r) => (r.cited ? 1 : 0))
    ),
    mean_confidence: mean(results.map((r) => r.confidence)),
  };

  console.log("── Summary ─────────────────────────────");
  console.table(summary);

  await writeFile(
    "eval-results.json",
    JSON.stringify({ summary, results }, null, 2)
  );
  console.log("\nWrote eval-results.json");
  console.log("Push to MLflow with:  python mlflow/log_metrics.py eval-results.json");
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
