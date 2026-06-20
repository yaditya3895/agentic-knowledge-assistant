import type { Citation } from "@/types";

/**
 * Renders the sources an answer was grounded in. Markers ([1], [2]...) line up
 * with the inline references in the answer text.
 */
export function Citations({ citations }: { citations: Citation[] }) {
  if (citations.length === 0) return null;

  return (
    <div className="mt-3 border-t border-paper-sunken pt-3">
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Sources
      </p>
      <ol className="space-y-1">
        {citations.map((c) => (
          <li key={c.marker} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded bg-paper-sunken text-xs font-medium text-ink-soft">
              {c.marker}
            </span>
            <span className="min-w-0">
              {c.url ? (
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-signal hover:underline"
                >
                  {c.title}
                </a>
              ) : (
                <span className="font-medium text-ink">{c.title}</span>
              )}
              <span className="ml-1.5 text-ink-muted">
                <SourceTag type={c.sourceType} />
                {c.locator ? ` · ${c.locator}` : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function SourceTag({ type }: { type: string }) {
  const label =
    { pdf: "PDF", wiki: "Wiki", ticket: "Ticket", doc: "Doc" }[type] ?? type;
  return (
    <span className="rounded bg-paper-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-soft">
      {label}
    </span>
  );
}
