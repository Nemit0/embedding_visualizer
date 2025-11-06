"use client";
import React from "react";
import Scatter3D from "@/components/Scatter3D";
import UploadBox from "@/components/UploadBox";
import ChatPanel from "@/components/ChatPanel";
import { pca3D, normalize3D, projectToPCs } from "@/lib/math";
import { mmr, topKSimilar } from "@/lib/similarity";
import { slidingWindowChunk, simpleParagraphChunk, suggestWindowParams, type Chunk } from "@/lib/chunk";

type Point2D = { x: number; y: number; label: string; color?: string };

const DEFAULT_DOCS = [
  `Advanced RAG refines chunking and retrieval. Sliding windows with overlaps preserve context. MMR diversification reduces redundancy in top-k results.`,
  `Reranking can use task-specific signals or a lightweight LLM pass to improve relevance. Parameters like window size, overlap, and lambda offer clear tradeoffs.`,
];

export default function AdvancedRagPage() {
  const [docs, setDocs] = React.useState<string>(DEFAULT_DOCS.join("\n\n"));
  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [embeddings, setEmbeddings] = React.useState<number[][]>([]);
  const [points, setPoints] = React.useState<any[]>([]);
  const [pcaModel, setPcaModel] = React.useState<{ mean: number[]; components: number[][] } | null>(null);
  const [queryPoint, setQueryPoint] = React.useState<{ x: number; y: number; z: number; color?: string } | null>(null);
  const [loadingEmbed, setLoadingEmbed] = React.useState(false);

  const [useSliding, setUseSliding] = React.useState(true);
  const [size, setSize] = React.useState(80);
  const [overlap, setOverlap] = React.useState(30);
  const [stats, setStats] = React.useState<{ chunks: number; avgChars: number } | null>(null);

  const [k, setK] = React.useState(4);
  const [lambda, setLambda] = React.useState(0.5);

  // ChatPanel integration
  async function askChat(query: string): Promise<{ context?: string; stream?: ReadableStream<Uint8Array>; answer?: string }> {
    if (embeddings.length === 0) throw new Error("Please build the index first (Chunk + Embed + Visualize)");
    // Embed query
    const qEmbResp = await fetch("/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: [query] }),
    });
    const qData = await qEmbResp.json();
    if (!qEmbResp.ok) throw new Error(qData.error || "Query embedding failed");
    const q = qData.embeddings[0] as number[];

    // Retrieve (MMR or cosine)
    const sel = mmr(q, embeddings, k, lambda);
    const fallback = sel.length ? sel : topKSimilar(q, embeddings, k);
    const idxs = (fallback.length ? fallback : sel).map((t) => t.index);

    const context = idxs.map((i) => `- ${chunks[i].text}`).join("\n");

    // Stream answer
    const resp = await fetch("/api/answer/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, context }),
    });
    if (!resp.ok) throw new Error("Failed to stream answer");

    // Update visualization for query point
    if (pcaModel) {
      const q3 = projectToPCs(q, pcaModel.mean, pcaModel.components);
      const all = [...points.map((p) => ({ x: p.x, y: p.y, z: p.z })), q3];
      const normAll = normalize3D(all);
      const normQuery = normAll[normAll.length - 1];
      const normChunks = normAll.slice(0, normAll.length - 1);
      setQueryPoint({ ...normQuery, color: "#10b981" });
      setPoints((prev) => prev.map((p, i) => ({ ...normChunks[i], label: p.label, color: idxs.includes(i) ? "#dc2626" : "#2563eb" })));
    }

    return { context, stream: resp.body ?? undefined };
  }

  async function buildIndex() {
    setLoadingEmbed(true);
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = useSliding
        ? slidingWindowChunk(docList, { size, overlap })
        : simpleParagraphChunk(docList);
      setChunks(ch);
      if (ch.length) {
        const total = ch.reduce((s, c) => s + c.text.length, 0);
        setStats({ chunks: ch.length, avgChars: Math.round(total / ch.length) });
      } else {
        setStats(null);
      }

      const resp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ch.map((c) => c.text) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Embedding failed");
      const embs: number[][] = data.embeddings;
      setEmbeddings(embs);

      const { coords, mean, components } = pca3D(embs);
      const norm3 = normalize3D(coords);
      const pts = norm3.map((p, i) => ({ x: p.x, y: p.y, z: p.z, label: chunks[i]?.text || `Chunk ${i}` }));
      setPoints(pts);
      setPcaModel({ mean, components });
      setQueryPoint(null);
    } catch (e: any) {
      alert(e?.message || "Failed to embed");
    } finally {
      setLoadingEmbed(false);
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
      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div className="min-h-[520px]">
          <ChatPanel onAsk={askChat} title="Chat (Advanced RAG)" placeholder="Ask about your arXiv imports or docs…" />
        </div>
        <div />
      </div>

      <h1 className="text-2xl font-semibold">Advanced RAG</h1>
      <p className="text-neutral-700 max-w-3xl">Enhanced retrieval with sliding-window chunking and MMR diversification.</p>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="space-y-3 md:col-span-1">
          <UploadBox onText={(text) => setDocs((d) => (d ? d + "\n\n" + text : text))} />
          <label className="block text-sm font-medium">Documents</label>
          <textarea value={docs} onChange={(e) => setDocs(e.target.value)} rows={10} className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 font-mono text-sm" />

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
              <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={size} min={32} onChange={(e) => setSize(parseInt(e.target.value || "80", 10))} />
            </label>
            <label className="flex items-center gap-2">
              Overlap
              <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={overlap} min={0} onChange={(e) => setOverlap(parseInt(e.target.value || "30", 10))} />
            </label>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2">
                Top K
                <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={k} min={1} onChange={(e) => setK(parseInt(e.target.value || "4", 10))} />
              </label>
              <label className="flex items-center gap-2">
                MMR λ
                <input type="range" min={0} max={1} step={0.05} value={lambda} onChange={(e) => setLambda(parseFloat(e.target.value))} />
                <span>{lambda.toFixed(2)}</span>
              </label>
            </div>
            {(() => {
              const { size: s, overlap: o } = suggestWindowParams(docs.split(/\n\s*\n/g).filter(Boolean));
              return <div className="text-xs text-neutral-600 dark:text-neutral-400">Suggestion: size≈{s} chars, overlap≈{o} chars (≈200t / 64t)</div>;
            })()}
          </div>

          <button onClick={buildIndex} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={loadingEmbed}>
            {loadingEmbed ? "Embedding…" : "Chunk + Embed + Visualize"}
          </button>
        </div>

        <div className="space-y-3 md:col-span-2">
          <label className="block text-sm font-medium">Embedding Space (PCA → 3D)</label>
          <div className="overflow-auto">
            <Scatter3D points={points as any} queryPoint={queryPoint as any} />
          </div>
          <p className="text-xs text-neutral-600">Hover to preview chunks.</p>
        </div>
      </div>
    </div>
  );
}
