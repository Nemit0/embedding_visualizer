"use client";
import React from "react";
import Scatter3D from "@/components/Scatter3D";
import UploadBox from "@/components/UploadBox";
import ChatPanel from "@/components/ChatPanel";
import { pca3D, normalize3D, projectToPCs } from "@/lib/math";
import { topKSimilar } from "@/lib/similarity";
import { simpleParagraphChunk, type Chunk } from "@/lib/chunk";

type Point2D = { x: number; y: number; label: string; color?: string };

const DEFAULT_DOCS = [
  `Retrieval-Augmented Generation (RAG) connects the reasoning power of large language models with external knowledge. Native RAG commonly uses chunking, embedding, and vector similarity to fetch relevant passages for a prompt.`,
  `Vector similarity retrieves documents that are semantically similar to a query. Cosine similarity on normalized embeddings is a common choice. Quality depends on chunking granularity and embedding model.`,
  `RAG answers improve when the retrieved context is grounded and specific. Careful prompt design encourages the model to quote or cite sources and to acknowledge uncertainty if the context is insufficient.`,
];

export default function NativeRagPage() {
  const [docs, setDocs] = React.useState<string>(DEFAULT_DOCS.join("\n\n"));
  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [embeddings, setEmbeddings] = React.useState<number[][]>([]);
  const [points, setPoints] = React.useState<any[]>([]);
  const [pcaModel, setPcaModel] = React.useState<{ mean: number[]; components: number[][] } | null>(null);
  const [queryPoint, setQueryPoint] = React.useState<{ x: number; y: number; z: number; color?: string } | null>(null);
  const [loadingEmbed, setLoadingEmbed] = React.useState(false);

  const [topK, setTopK] = React.useState(3);
  const [retrievedIdxs, setRetrievedIdxs] = React.useState<number[]>([]);

  async function handleEmbed() {
    setLoadingEmbed(true);
    setRetrievedIdxs([]);
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = simpleParagraphChunk(docList);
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
    } catch {}
  }, []);

  async function askChat(query: string): Promise<{ context?: string; stream?: ReadableStream<Uint8Array>; answer?: string }> {
    if (embeddings.length === 0) throw new Error("Please build the index first (Chunk + Embed + Visualize)");
    const qEmbResp = await fetch("/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: [query] }),
    });
    const qData = await qEmbResp.json();
    if (!qEmbResp.ok) throw new Error(qData.error || "Query embedding failed");
    const q = qData.embeddings[0] as number[];

    const top = topKSimilar(q, embeddings, topK);
    const idxs = top.map((t) => t.index);
    setRetrievedIdxs(idxs);

    const context = idxs.map((i) => `- ${chunks[i].text}`).join("\n");
    // start streaming answer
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
      <h1 className="text-2xl font-semibold">Native RAG</h1>
      <p className="text-neutral-700 max-w-3xl">
        Baseline RAG: paragraph chunking, embeddings, cosine similarity retrieval, and a
        concise answer using the retrieved context.
      </p>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div className="min-h-[520px]">
          <ChatPanel onAsk={askChat} title="Chat" placeholder="Ask about your documents…" />
        </div>
        <div className="space-y-3">
          <UploadBox onText={(text, filename) => setDocs((d) => (d ? d + "\n\n" + text : text))} />
          <label className="block text-sm font-medium">Documents</label>
          <textarea
            value={docs}
            onChange={(e) => setDocs(e.target.value)}
            rows={10}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 font-mono text-sm"
            placeholder="Paste documents here. Separate by blank lines."
          />
          <div className="flex items-center gap-4">
            <button
              onClick={handleEmbed}
              className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50"
              disabled={loadingEmbed}
            >
              {loadingEmbed ? "Embedding…" : "Chunk + Embed + Visualize"}
            </button>
            <label className="flex items-center gap-2 text-sm">
              Top K
              <input
                type="number"
                className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1"
                value={topK}
                min={1}
                onChange={(e) => setTopK(parseInt(e.target.value || "3", 10))}
              />
            </label>
          </div>
          <div className="space-y-3">
            <label className="block text-sm font-medium">Embedding Space (PCA → 3D)</label>
            <div className="overflow-auto">
              <Scatter3D points={points as any} queryPoint={queryPoint as any} />
            </div>
            <p className="text-xs text-neutral-600">Hover to preview chunks.</p>
            {retrievedIdxs.length > 0 && (
              <div className="text-xs text-neutral-700">Retrieved chunks: {retrievedIdxs.map((i) => `#${i}`).join(", ")}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
