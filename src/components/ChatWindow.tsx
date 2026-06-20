"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, Citation, EscalationReason } from "@/types";
import { Message } from "@/components/Message";

const STARTERS = [
  "How do I reset a customer's API key?",
  "What's our refund policy for annual plans?",
  "Why is a webhook returning 401 errors?",
];

let idSeq = 0;
const nextId = () => `m${++idSeq}-${Date.now()}`;

export function ChatWindow() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the transcript pinned to the latest message.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || streaming) return;

      const userMsg: ChatMessage = {
        id: nextId(),
        role: "user",
        content: question,
      };
      const assistantId = nextId();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
      };

      // History excludes the just-added pair.
      const history = messages;

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setInput("");
      setStreaming(true);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: question, history }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Request failed (${res.status})`);
        }

        await consumeNdjson(res.body, {
          onToken: (value) =>
            setMessages((prev) =>
              patch(prev, assistantId, (m) => ({
                ...m,
                content: m.content + value,
              }))
            ),
          onMeta: (meta) =>
            setMessages((prev) =>
              patch(prev, assistantId, (m) => ({
                ...m,
                citations: meta.citations,
                confidence: meta.confidence,
                escalated: meta.escalated,
                runId: meta.runId,
              }))
            ),
          onError: (msg) =>
            setMessages((prev) =>
              patch(prev, assistantId, (m) => ({
                ...m,
                content: msg,
                confidence: 0,
              }))
            ),
        });
      } catch {
        setMessages((prev) =>
          patch(prev, assistantId, (m) => ({
            ...m,
            content:
              "I couldn't reach the assistant. Check your connection and try again.",
            confidence: 0,
          }))
        );
      } finally {
        setStreaming(false);
      }
    },
    [messages, streaming]
  );

  const empty = messages.length === 0;

  return (
    <div className="flex h-full flex-col">
      {/* Transcript */}
      <div
        ref={scrollRef}
        className="scroll-quiet flex-1 overflow-y-auto px-4 py-6 sm:px-6"
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          {empty ? (
            <EmptyState onPick={send} />
          ) : (
            messages.map((m, i) => (
              <Message
                key={m.id}
                message={m}
                question={
                  m.role === "assistant" ? messages[i - 1]?.content : undefined
                }
                streaming={
                  streaming &&
                  m.role === "assistant" &&
                  i === messages.length - 1
                }
              />
            ))
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-paper-sunken bg-paper/80 px-4 py-4 backdrop-blur sm:px-6">
        <form
          className="mx-auto flex max-w-3xl items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={1}
            placeholder="Ask about a product, policy, or ticket…"
            className="max-h-40 min-h-[46px] flex-1 resize-none rounded-xl border border-paper-sunken bg-paper-raised px-4 py-3 text-[15px] text-ink outline-none placeholder:text-ink-muted focus:border-signal-soft focus:ring-2 focus:ring-signal-faint"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex h-[46px] items-center gap-2 rounded-xl bg-signal px-4 font-medium text-paper transition-colors hover:bg-signal-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-signal disabled:cursor-not-allowed disabled:opacity-50"
          >
            {streaming ? "Thinking…" : "Send"}
          </button>
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-center text-xs text-ink-muted">
          Answers are grounded in your knowledge base and cite their sources.
          Low-confidence questions are escalated to a human.
        </p>
      </div>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="mt-10 flex flex-col items-center text-center">
      <h2 className="text-2xl font-semibold text-ink">
        What can I help you find?
      </h2>
      <p className="mt-2 max-w-md text-ink-muted">
        I research across your documentation, wikis, and past tickets, then
        answer with sources you can verify.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {STARTERS.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="rounded-full border border-paper-sunken bg-paper-raised px-4 py-2 text-sm text-ink-soft transition-colors hover:border-signal-soft hover:text-ink"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── streaming helpers ─────────────────────────────────────────────────── */

interface MetaEvent {
  runId: string;
  citations: Citation[];
  confidence: number;
  escalated: boolean;
  escalationReason: EscalationReason | null;
}

async function consumeNdjson(
  body: ReadableStream<Uint8Array>,
  handlers: {
    onToken: (value: string) => void;
    onMeta: (meta: MetaEvent) => void;
    onError: (message: string) => void;
  }
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;

      try {
        const evt = JSON.parse(line);
        if (evt.type === "token") handlers.onToken(evt.value);
        else if (evt.type === "meta") handlers.onMeta(evt as MetaEvent);
        else if (evt.type === "error") handlers.onError(evt.message);
      } catch {
        // Ignore partial/garbled lines; the next read will complete them.
      }
    }
  }
}

function patch(
  list: ChatMessage[],
  id: string,
  fn: (m: ChatMessage) => ChatMessage
): ChatMessage[] {
  return list.map((m) => (m.id === id ? fn(m) : m));
}
