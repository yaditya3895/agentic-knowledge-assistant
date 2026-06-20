import { ChatWindow } from "@/components/ChatWindow";

export default function Home() {
  return (
    <main className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-paper-sunken bg-paper-raised px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-signal text-paper">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight text-ink">
              Knowledge Assistant
            </h1>
            <p className="text-xs text-ink-muted">
              Agentic RAG over your docs, wikis &amp; tickets
            </p>
          </div>
        </div>
        <a
          href="https://github.com/your-org/agentic-knowledge-assistant"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden rounded-lg border border-paper-sunken px-3 py-1.5 text-sm text-ink-soft transition-colors hover:border-signal-soft hover:text-ink sm:inline-block"
        >
          Docs
        </a>
      </header>

      <div className="min-h-0 flex-1">
        <ChatWindow />
      </div>
    </main>
  );
}
