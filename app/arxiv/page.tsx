"use client";
import React from "react";

type Entry = {
  id: string;
  arxivId: string;
  title: string;
  summary: string;
  authors: string[];
  pdfUrl: string;
  updated: string;
  published: string;
};

type RagTarget = "native" | "advanced" | "modular" | "enterprise" | "kg" | "multihop";

export default function ArxivPage() {
  const [q, setQ] = React.useState("all:retrieval-augmented OR ti:RAG");
  const [max, setMax] = React.useState(20);
  const [loading, setLoading] = React.useState(false);
  const [entries, setEntries] = React.useState<Entry[]>([]);
  const [target, setTarget] = React.useState<RagTarget>("enterprise");

  async function search() {
    setLoading(true);
    setEntries([]);
    try {
      const url = `/api/arxiv?q=${encodeURIComponent(q)}&max=${max}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "arXiv search failed");
      setEntries(data.entries || []);
    } catch (e: any) {
      alert(e?.message || "Search failed");
    } finally {
      setLoading(false);
    }
  }

  function asDoc(e: Entry): string {
    const authors = e.authors?.join(", ") || "";
    const abs = e.summary || "";
    return `[arXiv:${e.arxivId}] ${e.title}${authors ? ` — ${authors}` : ""}\n\nAbstract: ${abs}\nURL: https://arxiv.org/abs/${e.arxivId}`;
  }

  function applyTo(targetPath: RagTarget) {
    if (entries.length === 0) return;
    const docs = entries.map(asDoc).join("\n\n");
    try {
      localStorage.setItem("rag_import_docs", docs);
    } catch {}
    const route =
      targetPath === "native" ? "/native" :
      targetPath === "advanced" ? "/advanced" :
      targetPath === "modular" ? "/modular" :
      targetPath === "enterprise" ? "/enterprise" :
      targetPath === "kg" ? "/kg" :
      "/multihop";
    window.location.href = route;
  }

  function goOptimize() {
    if (entries.length === 0) return;
    const docs = entries.map(asDoc).join("\n\n");
    try {
      localStorage.setItem("rag_import_docs", docs);
      localStorage.removeItem("rag_import_chunk_cfg");
    } catch {}
    window.location.href = "/optimize";
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Import from arXiv</h1>
      <p className="text-neutral-700 max-w-3xl">
        Fetch abstracts from arXiv by keyword, then apply one of your RAG systems to the resulting corpus.
      </p>

      <div className="flex items-end gap-3">
        <div className="flex-1">
          <label className="block text-sm font-medium">Query</label>
          <input value={q} onChange={(e) => setQ(e.target.value)} className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2" placeholder="e.g., all:retrieval-augmented OR ti:RAG" />
        </div>
        <div>
          <label className="block text-sm font-medium">Max Results</label>
          <input type="number" value={max} min={1} max={50} onChange={(e) => setMax(parseInt(e.target.value || "20", 10))} className="w-28 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2" />
        </div>
        <button onClick={search} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={loading}>
          {loading ? "Searching…" : "Search"}
        </button>
      </div>

      <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 text-sm bg-white dark:bg-neutral-900">
        <div className="font-medium mb-1">Query Tips</div>
        <div className="space-y-1 text-neutral-700 dark:text-neutral-300">
          <div>
            Fields: <code className="px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">all:</code> (anywhere),
            <code className="ml-1 px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">ti:</code> (title),
            <code className="ml-1 px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">au:</code> (author),
            <code className="ml-1 px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">abs:</code> (abstract),
            <code className="ml-1 px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">cat:</code> (category),
            <code className="ml-1 px-1 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">id:</code> (arXiv id).
          </div>
          <div>
            Combine terms with <strong>AND</strong>, <strong>OR</strong>, <strong>ANDNOT</strong>; use parentheses to group.
          </div>
          <div className="text-neutral-800 dark:text-neutral-200">Examples:</div>
          <ul className="list-disc pl-5">
            <li><code>all:retrieval-augmented OR ti:RAG</code></li>
            <li><code>abs:"knowledge graph" AND cat:cs.IR</code></li>
            <li><code>ti:(hybrid retrieval) AND cat:cs.CL</code></li>
            <li><code>au:"Yoav Goldberg" ANDNOT cat:math.*</code></li>
          </ul>
          <div className="pt-1 text-xs">
            Tip: start broad with <code>all:</code>, then refine by <code>cat:</code> (e.g., <code>cs.CL</code>, <code>cs.IR</code>, <code>cs.AI</code>). See the
            {" "}
            <a className="underline" href="https://arxiv.org/help/api/user-manual#search_query" target="_blank" rel="noreferrer">arXiv API query guide</a>.
          </div>
        </div>
      </div>

      <div className="rounded-md border border-neutral-200 dark:border-neutral-700 max-h-96 overflow-auto">
        {entries.length === 0 ? (
          <div className="p-4 text-sm text-neutral-600">No results yet.</div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {entries.map((e, i) => (
              <div key={i} className="p-4">
                <div className="font-medium mb-1">{e.title}</div>
                <div className="text-xs text-neutral-600 mb-2">{e.authors.join(', ')}</div>
                <div className="text-sm text-neutral-800 dark:text-neutral-200 line-clamp-3 whitespace-pre-wrap">{e.summary}</div>
                <div className="text-xs text-neutral-600 mt-1">arXiv:{e.arxivId} — <a className="underline" href={`https://arxiv.org/abs/${e.arxivId}`} target="_blank">abs</a> · <a className="underline" href={e.pdfUrl} target="_blank">pdf</a></div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <label className="text-sm font-medium">Apply to:</label>
        <select value={target} onChange={(e) => setTarget(e.target.value as RagTarget)} className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 text-sm">
          <option value="native">Native RAG</option>
          <option value="advanced">Advanced RAG</option>
          <option value="modular">Modular RAG</option>
          <option value="enterprise">Enterprise RAG</option>
          <option value="kg">Knowledge Graph</option>
          <option value="multihop">Multi‑Hop</option>
        </select>
        <button onClick={() => applyTo(target)} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={entries.length === 0}>
          Go
        </button>
        <div className="ml-4" />
        <button onClick={goOptimize} className="px-3 py-2 rounded border border-neutral-300 dark:border-neutral-600 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50" disabled={entries.length === 0}>
          Optimize Chunks
        </button>
      </div>
    </div>
  );
}

