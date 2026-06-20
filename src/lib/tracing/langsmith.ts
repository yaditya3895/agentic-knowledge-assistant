/**
 * LangSmith tracing.
 *
 * LangChain/LangGraph emit traces automatically when the LANGCHAIN_TRACING_V2
 * and LANGCHAIN_API_KEY environment variables are set — there is no extra
 * wiring required at call sites. This module just validates configuration and
 * provides helpers so every run shows up with a useful, searchable name.
 */

let initialised = false;

export function initTracing(): void {
  if (initialised) return;
  initialised = true;

  if (process.env.LANGCHAIN_TRACING_V2 === "true") {
    if (!process.env.LANGCHAIN_API_KEY) {
      console.warn(
        "[langsmith] LANGCHAIN_TRACING_V2 is on but LANGCHAIN_API_KEY is missing — traces will not be sent."
      );
    } else {
      console.info(
        `[langsmith] tracing enabled → project "${
          process.env.LANGCHAIN_PROJECT ?? "default"
        }"`
      );
    }
  }
}

/** A short, human-scannable run name derived from the question. */
export function runName(question: string): string {
  const trimmed = question.trim().replace(/\s+/g, " ");
  const short = trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed;
  return `assistant: ${short}`;
}
