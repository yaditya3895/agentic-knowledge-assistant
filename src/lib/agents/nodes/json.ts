/**
 * LLMs occasionally wrap JSON in prose or code fences despite instructions.
 * This helper extracts and parses the first JSON object found, returning null
 * on failure so callers can fall back gracefully instead of throwing.
 */
export function parseJsonObject<T = Record<string, unknown>>(
  raw: string
): T | null {
  if (!raw) return null;

  // Strip ```json ... ``` fences if present.
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;

  // Find the outermost { ... } span.
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return null;

  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
