#!/usr/bin/env python
"""
MLflow sidecar — prompt versioning + evaluation metric logging.

The Node app logs lightweight retrieval metrics over MLflow's REST API at
runtime (see src/lib/mlflow/client.ts). This script handles the richer,
release-time logging that's most natural in Python:

  1. Logs the active prompt templates as artifacts + the PROMPT_VERSION param,
     so every evaluation run is tied to the exact prompts that produced it.
  2. Ingests the eval-results.json produced by `npm run evaluate` and logs the
     summary metrics (routing accuracy, groundedness, citation rate, mean
     confidence) to an MLflow run.

Works against either a local MLflow server or Databricks-hosted MLflow. With
Databricks + Unity Catalog you also get UC-governed model/prompt lineage.

Usage:
    python mlflow/log_metrics.py eval-results.json
    python mlflow/log_metrics.py eval-results.json --prompts ../src/lib/agents/prompts.ts

Env:
    MLFLOW_TRACKING_URI   http://localhost:5000  | databricks
    MLFLOW_EXPERIMENT     knowledge-assistant-eval
    DATABRICKS_HOST       (only for databricks tracking)
    DATABRICKS_TOKEN      (only for databricks tracking)
"""
import argparse
import json
import os
import re
import sys

import mlflow


def detect_prompt_version(prompts_path: str) -> str:
    """Pull PROMPT_VERSION out of the TypeScript prompts module."""
    try:
        with open(prompts_path, "r", encoding="utf-8") as fh:
            text = fh.read()
        match = re.search(r'PROMPT_VERSION\s*=\s*"([^"]+)"', text)
        if match:
            return match.group(1)
    except FileNotFoundError:
        pass
    return "unknown"


def main() -> int:
    parser = argparse.ArgumentParser(description="Log eval metrics to MLflow.")
    parser.add_argument("results", help="Path to eval-results.json")
    parser.add_argument(
        "--prompts",
        default=os.path.join(
            os.path.dirname(__file__), "..", "src", "lib", "agents", "prompts.ts"
        ),
        help="Path to prompts.ts (for versioning).",
    )
    args = parser.parse_args()

    with open(args.results, "r", encoding="utf-8") as fh:
        payload = json.load(fh)

    summary = payload.get("summary", {})
    prompt_version = summary.get("promptVersion") or detect_prompt_version(
        args.prompts
    )

    tracking_uri = os.environ.get("MLFLOW_TRACKING_URI", "http://localhost:5000")
    mlflow.set_tracking_uri(tracking_uri)
    mlflow.set_experiment(
        os.environ.get("MLFLOW_EXPERIMENT", "knowledge-assistant-eval")
    )

    with mlflow.start_run(run_name=f"eval-{prompt_version}"):
        # ── Prompt versioning ────────────────────────────────────────────
        mlflow.log_param("prompt_version", prompt_version)
        mlflow.log_param("n_cases", summary.get("n", 0))
        if os.path.exists(args.prompts):
            # Snapshot the exact prompts behind these metrics.
            mlflow.log_artifact(args.prompts, artifact_path="prompts")

        # ── Quality metrics ──────────────────────────────────────────────
        for key in (
            "accuracy_routing",
            "groundedness",
            "citation_rate",
            "mean_confidence",
        ):
            if key in summary and summary[key] is not None:
                mlflow.log_metric(key, float(summary[key]))

        # Per-case confidence as a stepped metric for distribution views.
        for i, case in enumerate(payload.get("results", [])):
            if "confidence" in case:
                mlflow.log_metric("case_confidence", float(case["confidence"]), step=i)

        # Keep the full results as an artifact for auditability.
        mlflow.log_artifact(args.results, artifact_path="eval")

    print(f"Logged eval for prompt {prompt_version} to {tracking_uri}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
