"use client";
import React from "react";
import UploadBox from "@/components/UploadBox";
import { slidingWindowChunk, simpleParagraphChunk, type Chunk } from "@/lib/chunk";

type RetrievalStep = { question: string; retrieved: string[]; answer: string };
type MultiHopResult = { steps: RetrievalStep[]; finalAnswer: string; totalRetrievals: number };

export default function MultiHopPage() {
  const [docs, setDocs] = React.useState<string>("");
  const [useSliding, setUseSliding] = React.useState(true);
  const [size, setSize] = React.useState(220);
  const [overlap, setOverlap] = React.useState(80);
  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [embeddings, setEmbeddings] = React.useState<number[][]>([]);

  const [query, setQuery] = React.useState("");
  const [maxHops, setMaxHops] = React.useState(3);
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<MultiHopResult | null>(null);

  async function buildIndex() {
    setResult(null);
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = useSliding ? slidingWindowChunk(docList, { size, overlap }) : simpleParagraphChunk(docList);
      setChunks(ch);
      const resp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ch.map((c) => c.text) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Embedding failed");
      setEmbeddings(data.embeddings);
    } catch (e: any) {
      alert(e?.message || "Failed to build index");
    }
  }

  async function run() {
    if (!query.trim() || embeddings.length === 0) return;
    setRunning(true);
    setResult(null);
    try {
      const resp = await fetch("/api/multihop/selfask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          maxHops,
          chunks: chunks.map((c) => c.text),
          embeddings,
          topK: 5,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Self-Ask failed");
      setResult(data as any);
    } catch (e: any) {
      alert(e?.message || "Multi-hop failed");
    } finally {
      setRunning(false);
    }
  }

  React.useEffect(() => {
    try {
      const imported = localStorage.getItem("rag_import_docs");
      if (imported && imported.trim()) {
        setDocs(imported);
        localStorage.removeItem("rag_import_docs");
      }
      const cfgRaw = localStorage.getItem("rag_import_chunk_cfg");
      if (cfgRaw) {
        const cfg = JSON.parse(cfgRaw);
        if (cfg && cfg.useSliding) {
          setUseSliding(true);
          if (typeof cfg.size === "number") setSize(cfg.size);
          if (typeof cfg.overlap === "number") setOverlap(cfg.overlap);
        }
        localStorage.removeItem("rag_import_chunk_cfg");
      }
    } catch {}
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Multi‑Hop RAG</h1>
      <p className="text-neutral-700 max-w-3xl">
        Demonstrates the Self‑Ask pattern with iterative retrieval over your chunked corpus.
      </p>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="space-y-3 md:col-span-1">
          <UploadBox onText={(text) => setDocs((d) => (d ? d + "\n\n" + text : text))} />
          <label className="block text-sm font-medium">Documents</label>
          <textarea
            value={docs}
            onChange={(e) => setDocs(e.target.value)}
            rows={10}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 font-mono text-sm"
          />
          <div className="text-sm font-medium">Chunking</div>
          <div className="flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useSliding} onChange={(e) => setUseSliding(e.target.checked)} />
              Sliding window
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label className="flex items-center gap-2">
              Size
              <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={size} min={64} onChange={(e) => setSize(parseInt(e.target.value || "220", 10))} />
            </label>
            <label className="flex items-center gap-2">
              Overlap
              <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={overlap} min={0} onChange={(e) => setOverlap(parseInt(e.target.value || "80", 10))} />
            </label>
          </div>
          <button onClick={buildIndex} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={!docs.trim()}>
            Build Index
          </button>
          <div className="text-xs text-neutral-600">Chunks: {chunks.length}</div>
        </div>

        <div className="space-y-3 md:col-span-2">
          <label className="block text-sm font-medium">Ask a Multi‑Hop Question</label>
          <div className="flex items-center gap-3">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void run();
                }
              }}
              className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2"
              placeholder="e.g., What company was founded by the inventor of the iPhone?"
            />
            <label className="flex items-center gap-2 text-sm">
              Max Hops
              <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={maxHops} min={1} max={5} onChange={(e) => setMaxHops(parseInt(e.target.value || "3", 10))} />
            </label>
            <button onClick={run} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={running || embeddings.length === 0}>
              {running ? "Reasoning…" : "Run Self‑Ask"}
            </button>
          </div>

          {result && (
            <div className="space-y-3">
              <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-white dark:bg-neutral-900 text-sm">
                <div className="font-medium mb-2">Steps ({result.steps.length})</div>
                {result.steps.map((s, i) => (
                  <div key={i} className="mb-3">
                    <div className="font-medium">Step {i + 1}: {s.question}</div>
                    <div className="text-neutral-600 dark:text-neutral-400">Retrieved: {s.retrieved.slice(0,2).map((t) => t.slice(0, 80)).join(" • ")}{s.retrieved.length > 2 ? " …" : ""}</div>
                    <div>Interim: {s.answer}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-white dark:bg-neutral-900">
                <div className="font-medium mb-1">Final Answer</div>
                <div className="whitespace-pre-wrap">{result.finalAnswer}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
