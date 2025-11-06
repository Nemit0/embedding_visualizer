"use client";
import React from "react";

type Message = { role: "user" | "assistant" | "context"; content: string };

type Props = {
  onAsk: (q: string) => Promise<{ context?: string; stream?: ReadableStream<Uint8Array> | AsyncIterable<any>; answer?: string }>;
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  height?: number; // fixed height for scrollable panel
};

export default function ChatPanel({ onAsk, placeholder = "Ask a question…", disabled = false, title = "Chat", height = 520 }: Props) {
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [input, setInput] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  async function send() {
    const q = input.trim();
    if (!q || loading || disabled) return;
    setError(null);
    setMessages((m) => [...m, { role: "user", content: q }]);
    setInput("");
    setLoading(true);
    try {
      const res = await onAsk(q);
      if (res.context) {
        setMessages((m) => [...m, { role: "context", content: res.context! }]);
      }
      if (res.stream) {
        setMessages((m) => [...m, { role: "assistant", content: "" }]);
        const append = (chunk: string) => {
          setMessages((m) => {
            const copy = m.slice();
            copy[copy.length - 1] = { ...copy[copy.length - 1], content: (copy[copy.length - 1].content || "") + chunk } as Message;
            return copy;
          });
        };
        const rs: any = res.stream as any;
        const decoder = new TextDecoder();
        // Prefer reader to avoid numeric chunk stringification in browsers where ReadableStream is async-iterable
        if (rs && typeof rs.getReader === "function") {
          const reader = (rs as ReadableStream<Uint8Array>).getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) append(decoder.decode(value));
          }
        } else if (rs && rs[Symbol.asyncIterator]) {
          for await (const part of rs as AsyncIterable<any>) {
            if (part instanceof Uint8Array) append(decoder.decode(part));
            else append(String(part));
          }
        }
      } else if (res.answer) {
        setMessages((m) => [...m, { role: "assistant", content: res.answer! }]);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to answer");
      setMessages((m) => [...m, { role: "assistant", content: "Sorry, I couldn’t answer that." }]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  React.useEffect(() => {
    // auto-scroll to bottom when messages update
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <div className="flex flex-col rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900" style={{ height }}>
      <div className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 text-sm font-medium">{title}</div>
      <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {messages.length === 0 ? (
          <div className="text-sm text-neutral-500">Start a conversation by asking about your documents.</div>
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              className={`max-w-[90%] whitespace-pre-wrap rounded-md px-3 py-2 border text-sm ${
                m.role === "user"
                  ? "ml-auto bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700"
                  : m.role === "context"
                  ? "mr-auto bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800"
                  : "mr-auto bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700"
              }`}
            >
              {m.role === "context" ? <div className="text-[11px] uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-1">Fetched Info</div> : null}
              {m.content}
            </div>
          ))
        )}
        {loading && <div className="text-xs text-neutral-500">Assistant is typing…</div>}
        {error && <div className="text-xs text-red-600">{error}</div>}
      </div>
      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder={placeholder}
          className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 text-sm"
        />
        <div className="mt-2 flex items-center justify-end">
          <button onClick={send} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={loading || disabled}>
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
