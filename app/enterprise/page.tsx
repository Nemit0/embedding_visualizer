"use client";
import React from "react";
import UploadBox from "@/components/UploadBox";
import { simpleParagraphChunk, type Chunk } from "@/lib/chunk";
import { BM25, hybridSearch } from "@/lib/bm25";
import { cosineSim } from "@/lib/similarity";
import { SemanticCache } from "@/lib/semanticCache";
import { evaluateRAG, type RAGASMetrics } from "@/lib/evaluation";
import ChatPanel from "@/components/ChatPanel";

const DEFAULT_DOCS = [
  `Microsoft Corporation was founded by Bill Gates and Paul Allen in 1975. The company is headquartered in Redmond, Washington.`,
  `Google was founded by Larry Page and Sergey Brin in 1998 while they were Ph.D. students at Stanford University.`,
  `Apple Inc. was co-founded by Steve Jobs, Steve Wozniak, and Ronald Wayne in 1976. Steve Jobs served as CEO until 2011.`,
];

export default function EnterprisePage() {
  const [docs, setDocs] = React.useState<string>(DEFAULT_DOCS.join("\n\n"));
  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [embeddings, setEmbeddings] = React.useState<number[][]>([]);
  const [bm25, setBm25] = React.useState<BM25 | null>(null);
  const [cache] = React.useState(() => new SemanticCache(50, 0.92, 30));

  const [query, setQuery] = React.useState("");
  const [useHybrid, setUseHybrid] = React.useState(true);
  const [useHyDE, setUseHyDE] = React.useState(false);
  const [useCitations, setUseCitations] = React.useState(true);
  const [alpha, setAlpha] = React.useState(0.5);
  const [k, setK] = React.useState(3);
  const [useRerank, setUseRerank] = React.useState(false);
  const [rerankTopN, setRerankTopN] = React.useState(10);

  const [loading, setLoading] = React.useState(false);
  
  const [metrics, setMetrics] = React.useState<RAGASMetrics | null>(null);
  const [cacheStats, setCacheStats] = React.useState({ hits: 0, size: 0 });

  async function buildIndex() {
    setLoading(true);
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = simpleParagraphChunk(docList);
      setChunks(ch);

      // Build embeddings
      const resp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ch.map((c) => c.text) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error);
      setEmbeddings(data.embeddings);

      // Build BM25 index
      const bm25Index = new BM25();
      bm25Index.fit(ch.map((c) => c.text));
      setBm25(bm25Index);

      cache.clear(); // Clear cache when index changes
    } catch (e: any) {
      alert(e?.message || "Failed to build index");
    } finally {
      setLoading(false);
    }
  }

  async function ask() {
    if (!query.trim() || embeddings.length === 0 || !bm25) return;

    setLoading(true);
    setMetrics(null);

    try {
      let actualQuery = query;

      // Step 1: Optional HyDE transformation
      if (useHyDE) {
        const hydeRes = await fetch("/api/hyde", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });
        const hydeData = await hydeRes.json();
        if (!hydeRes.ok) throw new Error(hydeData.error || "HyDE failed");
        actualQuery = hydeData.text || query;
      }

      // Get query embedding
      const qEmbResp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: [actualQuery] }),
      });
      const qData = await qEmbResp.json();
      if (!qEmbResp.ok) throw new Error(qData.error);
      const queryEmb = qData.embeddings[0] as number[];

      // Check cache
      const cached = cache.get(queryEmb);
      if (cached) {
        const stats = cache.getStats();
        setCacheStats({ size: stats.size, hits: stats.totalHits });
        setLoading(false);
        return;
      }

      // Step 2: Retrieval (hybrid or dense)
      let indices: number[];
      if (useHybrid) {
        const denseScores = embeddings.map((emb) => cosineSim(queryEmb, emb));
        const hybridResults = hybridSearch(actualQuery, denseScores, bm25, Math.max(k * 2, rerankTopN), alpha);
        indices = hybridResults.map((r) => r.index);
      } else {
        const denseScores = embeddings.map((emb, i) => ({ index: i, score: cosineSim(queryEmb, emb) }));
        denseScores.sort((a, b) => b.score - a.score);
        indices = denseScores.map((r) => r.index);
      }

      // Optional Step 2b: LLM re-ranking on top-N candidates
      if (useRerank) {
        const topN = indices.slice(0, Math.min(rerankTopN, indices.length));
        const reresp = await fetch("/api/rerank", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query,
            documents: chunks.map((c) => c.text),
            indices: topN,
          }),
        });
        const redata = await reresp.json();
        if (!reresp.ok) throw new Error(redata.error || "Re-ranking failed");
        const reranked = (redata.reranked as { index: number; score: number }[]).map((r) => r.index);
        indices = reranked.concat(indices.filter((i) => !reranked.includes(i))); // prefer reranked order then rest
      }

      // Final top-K for generation
      indices = indices.slice(0, k);

      // Step 3: Build context with citations
      const context = useCitations
        ? indices.map((i, idx) => `[${idx + 1}] ${chunks[i].text}`).join("\n\n")
        : indices.map((i) => chunks[i].text).join("\n\n");

      // Step 4: Generate answer via server API (supports citation prompting)
      const ansResp = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, context, requireCitations: useCitations }),
      });
      const ansData = await ansResp.json();
      if (!ansResp.ok) throw new Error(ansData.error || "Answer failed");
      const generatedAnswer = ansData.answer as string;

      // Cache the result
      cache.set(query, queryEmb, { answer: generatedAnswer, indices });
      {
        const stats = cache.getStats();
        setCacheStats({ size: stats.size, hits: stats.totalHits });
      }

      // Step 5: Evaluate with RAGAS
      const evaluation = await evaluateRAG(
        query,
        generatedAnswer,
        context,
        process.env.NEXT_PUBLIC_OPENAI_API_KEY || ""
      );
      setMetrics(evaluation.metrics);
    } catch (e: any) {
      alert(e?.message || "Query failed");
    } finally {
      setLoading(false);
    }
  }

  // ChatPanel integration
  async function askChat(queryText: string): Promise<{ context?: string; stream?: ReadableStream<Uint8Array> | AsyncIterable<string>; answer?: string }> {
    if (!queryText.trim() || embeddings.length === 0 || !bm25) throw new Error("Build the index first (Embeddings + BM25)");
    let actualQuery = queryText;

    // Optional HyDE via server
    if (useHyDE) {
      const hydeRes = await fetch("/api/hyde", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: queryText }) });
      const hydeData = await hydeRes.json();
      if (!hydeRes.ok) throw new Error(hydeData.error || "HyDE failed");
      actualQuery = hydeData.text || queryText;
    }

    // Embed query
    const qEmbResp = await fetch("/api/embeddings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texts: [actualQuery] }) });
    const qData = await qEmbResp.json();
    if (!qEmbResp.ok) throw new Error(qData.error || "Query embedding failed");
    const queryEmb = qData.embeddings[0] as number[];

    // Retrieval (hybrid or dense)
    let indices: number[];
    if (useHybrid) {
      const denseScores = embeddings.map((emb) => cosineSim(queryEmb, emb));
      const hybridResults = hybridSearch(actualQuery, denseScores, bm25, Math.max(k * 2, useRerank ? rerankTopN : k), alpha);
      indices = hybridResults.map((r) => r.index);
    } else {
      const denseScores = embeddings.map((emb, i) => ({ index: i, score: cosineSim(queryEmb, emb) }));
      denseScores.sort((a, b) => b.score - a.score);
      indices = denseScores.map((r) => r.index);
    }

    // Optional LLM re‑rank
    if (useRerank) {
      const topN = indices.slice(0, Math.min(rerankTopN, indices.length));
      const reresp = await fetch("/api/rerank", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: queryText, documents: chunks.map((c) => c.text), indices: topN }) });
      const redata = await reresp.json();
      if (!reresp.ok) throw new Error(redata.error || "Re-ranking failed");
      const reranked = (redata.reranked as { index: number; score: number }[]).map((r) => r.index);
      indices = reranked.concat(indices.filter((i) => !reranked.includes(i)));
    }

    indices = indices.slice(0, k);
    const context = useCitations ? indices.map((i, idx) => `[${idx + 1}] ${chunks[i].text}`).join("\n\n") : indices.map((i) => chunks[i].text).join("\n\n");

    // Use non-stream (citation enforcement) or stream (simple)
    const resp = await fetch("/api/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: queryText, context, requireCitations: useCitations }) });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Answer failed");
    return { context, answer: data.answer };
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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Enterprise RAG</h1>
      <p className="text-neutral-700 max-w-3xl">
        State-of-the-art RAG with: Hybrid Search (Dense + BM25), HyDE query transformation,
        Citation-based prompting, RAGAS evaluation, and Semantic Caching.
      </p>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div className="min-h-[520px]">
          <ChatPanel onAsk={askChat} title="Chat (Enterprise RAG)" placeholder="Ask about your arXiv imports or docs…" />
        </div>
        <div />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <UploadBox onText={(text) => setDocs((d) => (d ? d + "\n\n" + text : text))} />
          <label className="block text-sm font-medium">Documents</label>
          <textarea
            value={docs}
            onChange={(e) => setDocs(e.target.value)}
            rows={10}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 font-mono text-sm"
          />
          <button
            onClick={buildIndex}
            className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50"
            disabled={loading}
          >
            {loading ? "Building..." : "Build Index (Embeddings + BM25)"}
          </button>
          <div className="text-xs text-neutral-600">
            Chunks: {chunks.length} | Cache: {cacheStats.size} entries, {cacheStats.hits} total
            hits
          </div>
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium">Configuration</label>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useHybrid}
                onChange={(e) => setUseHybrid(e.target.checked)}
              />
              Hybrid Search (Dense + BM25)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useHyDE}
                onChange={(e) => setUseHyDE(e.target.checked)}
              />
              HyDE Query Transformation
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useCitations}
                onChange={(e) => setUseCitations(e.target.checked)}
              />
              Require Citations in Answer
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useRerank}
                onChange={(e) => setUseRerank(e.target.checked)}
              />
              LLM Re‑ranking
            </label>
          </div>

          {useHybrid && (
            <div>
              <label className="block text-sm mb-1">
                Hybrid Alpha (Dense weight): {alpha.toFixed(2)}
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={alpha}
                onChange={(e) => setAlpha(parseFloat(e.target.value))}
                className="w-full"
              />
              <div className="text-xs text-neutral-600">
                0 = pure BM25, 1 = pure dense
              </div>
            </div>
          )}

          <div>
            <label className="text-sm flex items-center gap-2">
              Top K
              <input
                type="number"
                value={k}
                min={1}
                max={10}
                onChange={(e) => setK(parseInt(e.target.value) || 3)}
                className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1"
              />
            </label>
          </div>
          {useRerank && (
            <div>
              <label className="text-sm flex items-center gap-2">
                Re‑rank Top N
                <input
                  type="number"
                  value={rerankTopN}
                  min={3}
                  max={40}
                  onChange={(e) => setRerankTopN(parseInt(e.target.value) || 10)}
                  className="w-24 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6 hidden">
        <div className="space-y-3">
          <label className="block text-sm font-medium">Query</label>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask();
              }
            }}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2"
            placeholder="Ask a question..."
          />
          <button
            onClick={ask}
            className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50"
            disabled={loading || embeddings.length === 0}
          >
            {loading ? "Processing..." : "Ask (Enterprise RAG)"}
          </button>
          
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium">Answer</label>
          <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-white dark:bg-neutral-900 min-h-32 max-h-64 overflow-auto whitespace-pre-wrap">
            
          </div>
        </div>
      </div>

      {metrics && (
        <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-4 bg-white dark:bg-neutral-900">
          <h3 className="font-medium mb-3">RAGAS Evaluation Metrics</h3>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
            <div>
              <div className="text-neutral-600">Faithfulness</div>
              <div className="text-xl font-semibold">
                {(metrics.faithfulness * 100).toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-neutral-600">Answer Relevancy</div>
              <div className="text-xl font-semibold">
                {(metrics.answerRelevancy * 100).toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-neutral-600">Context Relevancy</div>
              <div className="text-xl font-semibold">
                {(metrics.contextRelevancy * 100).toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-neutral-600">Context Recall</div>
              <div className="text-xl font-semibold">
                {(metrics.contextRecall * 100).toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-neutral-600">Context Precision</div>
              <div className="text-xl font-semibold">
                {(metrics.contextPrecision * 100).toFixed(0)}%
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
