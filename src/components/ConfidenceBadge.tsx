/**
 * Small badge that surfaces the self-check confidence score next to an answer,
 * so users can see how sure the assistant was. Color-coded by band.
 */
export function ConfidenceBadge({
  confidence,
  escalated,
}: {
  confidence: number;
  escalated: boolean;
}) {
  if (escalated) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-flag-faint px-2.5 py-0.5 text-xs font-medium text-flag">
        <Dot className="bg-flag" />
        Escalated to human
      </span>
    );
  }

  const pct = Math.round(confidence * 100);
  const band =
    confidence >= 0.8
      ? { label: "High confidence", cls: "bg-signal-faint text-signal", dot: "bg-signal" }
      : confidence >= 0.6
      ? { label: "Confident", cls: "bg-signal-faint text-signal-soft", dot: "bg-signal-soft" }
      : { label: "Low confidence", cls: "bg-flag-faint text-flag", dot: "bg-flag" };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${band.cls}`}
      title={`Self-check confidence: ${pct}%`}
    >
      <Dot className={band.dot} />
      {band.label} · {pct}%
    </span>
  );
}

function Dot({ className }: { className: string }) {
  return <span className={`h-1.5 w-1.5 rounded-full ${className}`} />;
}
