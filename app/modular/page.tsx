"use client";
import React from "react";
import Scatter3D from "@/components/Scatter3D";
import UploadBox from "@/components/UploadBox";
import ChatPanel from "@/components/ChatPanel";
import { pca3D, normalize3D, projectToPCs } from "@/lib/math";
import { mmr, topKSimilar } from "@/lib/similarity";
import { slidingWindowChunk, simpleParagraphChunk, suggestWindowParams, type Chunk } from "@/lib/chunk";

type Point2D = { x: number; y: number; label: string; color?: string };

type Splitter = "paragraph" | "sliding";
type Retriever = "cosine" | "mmr";

const DEFAULT_DOCS = [
  `Modular RAG frames the system as composable steps: split → embed → store → retrieve → rerank → synthesize. This page lets you configure and run the pipeline end-to-end.`,
];

export default function ModularRagPage() {
  const [docs, setDocs] = React.useState<string>(DEFAULT_DOCS.join("\n\n"));
  const [splitter, setSplitter] = React.useState<Splitter>("sliding");
  const [size, setSize] = React.useState(80);
  const [overlap, setOverlap] = React.useState(30);
  const [retriever, setRetriever] = React.useState<Retriever>("cosine");
  const [lambda, setLambda] = React.useState(0.5);
  const [k, setK] = React.useState(3);

  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [embeddings, setEmbeddings] = React.useState<number[][]>([]);
  const [points, setPoints] = React.useState<any[]>([]);
  const [pcaModel, setPcaModel] = React.useState<{ mean: number[]; components: number[][] } | null>(null);
  const [queryPoint, setQueryPoint] = React.useState<{ x: number; y: number; z: number; color?: string } | null>(null);
  const [loadingBuild, setLoadingBuild] = React.useState(false);
  

  async function build() {
    setLoadingBuild(true);
    
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = splitter === "sliding"
        ? slidingWindowChunk(docList, { size, overlap })
        : simpleParagraphChunk(docList);
      setChunks(ch);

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
      setPoints(norm3.map((p, i) => ({ x: p.x, y: p.y, z: p.z, label: ch[i]?.text || `Chunk ${i}` })));
      setPcaModel({ mean, components });
      setQueryPoint(null);
    } catch (e: any) {
      alert(e?.message || "Failed to build pipeline");
    } finally {
      setLoadingBuild(false);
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
          setSplitter("sliding");
          if (typeof cfg.size === "number") setSize(cfg.size);
          if (typeof cfg.overlap === "number") setOverlap(cfg.overlap);
        }
        localStorage.removeItem("rag_import_chunk_cfg");
      }
    } catch {}
  }, []);

  

  // ChatPanel integration
  async function askChat(query: string): Promise<{ context?: string; stream?: ReadableStream<Uint8Array>; answer?: string }> {
    if (!query || embeddings.length === 0) throw new Error("Please build the pipeline first (Chunk + Embed)");
    const qEmbResp = await fetch("/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: [query] }),
    });
    const qData = await qEmbResp.json();
    if (!qEmbResp.ok) throw new Error(qData.error || "Query embedding failed");
    const q = qData.embeddings[0] as number[];

    const idxs = (retriever === "cosine" ? topKSimilar(q, embeddings, k) : mmr(q, embeddings, k, lambda)).map((t) => t.index);
    const context = idxs.map((i) => `- ${chunks[i].text}`).join("\n");

    // Stream answer
    const resp = await fetch("/api/answer/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, context }),
    });
    if (!resp.ok) throw new Error("Failed to stream answer");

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

  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div className="min-h-[520px]">
          <ChatPanel onAsk={askChat} title="Chat (Modular RAG)" placeholder="Ask about your arXiv imports or docs…" />
        </div>
        <div />
      </div>
      <h1 className="text-2xl font-semibold">Modular RAG</h1>
      <p className="text-neutral-700 max-w-3xl">
        Configure a RAG pipeline with pluggable steps. Useful for comparing choices and
        teaching the flow of data.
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

          <div className="space-y-2">
            <div className="text-sm font-medium">Splitter</div>
            <div className="flex gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="splitter" checked={splitter === "paragraph"} onChange={() => setSplitter("paragraph")} />
                Paragraphs
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="splitter" checked={splitter === "sliding"} onChange={() => setSplitter("sliding")} />
                Sliding window
              </label>
            </div>
            {splitter === "sliding" && (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <label className="flex items-center gap-2">
                  Size
                  <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={size} min={32} onChange={(e) => setSize(parseInt(e.target.value || "80", 10))} />
                </label>
                <label className="flex items-center gap-2">
                  Overlap
                  <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={overlap} min={0} onChange={(e) => setOverlap(parseInt(e.target.value || "30", 10))} />
                </label>
                <div className="col-span-2">
                  <button
                    type="button"
                    className="text-xs underline text-neutral-600 dark:text-neutral-400"
                    onClick={() => {
                      const { size: s, overlap: o } = suggestWindowParams(docs.split(/\n\s*\n/g).filter(Boolean));
                      setSize(s);
                      setOverlap(o);
                    }}
                  >
                    Auto-size chunking (≈200t, overlap 64t)
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">Retriever</div>
            <div className="flex flex-wrap gap-3 items-center text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="retriever" checked={retriever === "cosine"} onChange={() => setRetriever("cosine")} />
                Cosine top-k
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="retriever" checked={retriever === "mmr"} onChange={() => setRetriever("mmr")} />
                MMR
              </label>
              <label className="flex items-center gap-2">
                Top K
                <input type="number" className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" value={k} min={1} onChange={(e) => setK(parseInt(e.target.value || "3", 10))} />
              </label>
              {retriever === "mmr" && (
                <label className="flex items-center gap-2">
                  λ
                  <input type="range" min={0} max={1} step={0.05} value={lambda} onChange={(e) => setLambda(parseFloat(e.target.value))} />
                  <span>{lambda.toFixed(2)}</span>
                </label>
              )}
            </div>
          </div>

          <button onClick={build} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={loadingBuild}>
            {loadingBuild ? "Building…" : "Build Pipeline + Visualize"}
          </button>
        </div>

        <div className="space-y-3 md:col-span-2">
          <label className="block text-sm font-medium">Embedding Space (PCA → 2D)</label>
          <div className="overflow-auto">
            <Scatter3D points={points as any} queryPoint={queryPoint as any} width={900} height={420} />
          </div>
          <p className="text-xs text-neutral-600">Hover to preview chunks.</p>
        </div>
      </div>

      
    </div>
  );
}
