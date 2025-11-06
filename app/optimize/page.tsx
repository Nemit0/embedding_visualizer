"use client";
import React from "react";
import UploadBox from "@/components/UploadBox";
import { slidingWindowChunk, suggestWindowParams, type Chunk } from "@/lib/chunk";
import { topKSimilar, mmr } from "@/lib/similarity";

type QA = { question: string; answer: string };
type Candidate = { sizeT: number; overlapT: number };

export default function OptimizerPage() {
  const [docs, setDocs] = React.useState<string>("");
  const [qas, setQAs] = React.useState<QA[]>([]);
  const [nQAs, setNQAs] = React.useState(5);
  const [generating, setGenerating] = React.useState(false);

  const [k, setK] = React.useState(3);
  const [useMMR, setUseMMR] = React.useState(false);
  const [lambda, setLambda] = React.useState(0.5);
  const [sizes, setSizes] = React.useState<string>("150, 250, 350"); // tokens
  const [overlaps, setOverlaps] = React.useState<string>("32, 64, 96"); // tokens

  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<Array<{ cand: Candidate; score: number; details: string }>>([]);
  const [progress, setProgress] = React.useState<string>("");
  const [target, setTarget] = React.useState<"native" | "advanced" | "modular" | "enterprise" | "kg" | "multihop">("advanced");

  async function generateQAs() {
    if (!docs.trim()) return;
    setGenerating(true);
    try {
      const resp = await fetch("/api/qa/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docs, n: nQAs }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to generate QAs");
      setQAs(data.qas || []);
    } catch (e: any) {
      alert(e?.message || "QA generation failed");
    } finally {
      setGenerating(false);
    }
  }

  function tokensToChars(t: number) {
    return Math.max(32, Math.round(t * 4));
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

  async function runOptimization() {
    if (!docs.trim() || qas.length === 0) return alert("Add documents and QAs first.");
    setRunning(true);
    setResults([]);
    setProgress("Preparing candidates…");
    try {
      const sizeList = sizes.split(",").map((s) => parseInt(s.trim(), 10)).filter((x) => !isNaN(x));
      const overlapList = overlaps.split(",").map((s) => parseInt(s.trim(), 10)).filter((x) => !isNaN(x));
      const candidates: Candidate[] = [];
      for (const st of sizeList) for (const ot of overlapList) candidates.push({ sizeT: st, overlapT: ot });

      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);

      // Evaluate each candidate sequentially to avoid rate limits.
      const out: Array<{ cand: Candidate; score: number; details: string }> = [];
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        setProgress(`Evaluating ${ci + 1}/${candidates.length} (size≈${cand.sizeT}t, overlap≈${cand.overlapT}t)…`);

        const size = tokensToChars(cand.sizeT);
        const overlap = tokensToChars(cand.overlapT);
        const chunks = slidingWindowChunk(docList, { size, overlap });

        const embResp = await fetch("/api/embeddings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texts: chunks.map((c) => c.text) }),
        });
        const embData = await embResp.json();
        if (!embResp.ok) throw new Error(embData.error || "Embeddings failed");
        const embeddings: number[][] = embData.embeddings;

        let total = 0;
        let reasons: string[] = [];
        for (let qi = 0; qi < qas.length; qi++) {
          const qa = qas[qi];
          setProgress(`Evaluating cfg ${ci + 1}/${candidates.length}, QA ${qi + 1}/${qas.length}…`);
          // Embed question
          const qEmbResp = await fetch("/api/embeddings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ texts: [qa.question] }),
          });
          const qEmbData = await qEmbResp.json();
          if (!qEmbResp.ok) throw new Error(qEmbData.error || "Query embedding failed");
          const qv = qEmbData.embeddings[0] as number[];

          const indices = (useMMR ? mmr(qv, embeddings, k, lambda) : topKSimilar(qv, embeddings, k)).map((r) => r.index);
          const context = indices.map((i) => `- ${chunks[i].text}`).join("\n");

          // Answer with current context
          const ansResp = await fetch("/api/answer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: qa.question, context }),
          });
          const ansData = await ansResp.json();
          if (!ansResp.ok) throw new Error(ansData.error || "Answer failed");
          const answer = ansData.answer as string;

          // Grade with GPT
          const gradeResp = await fetch("/api/qa/grade", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: qa.question, reference: qa.answer, answer, context }),
          });
          const gradeData = await gradeResp.json();
          if (!gradeResp.ok) throw new Error(gradeData.error || "Grade failed");
          total += Number(gradeData.score || 0);
          if (gradeData.reason) reasons.push(`Q${qi + 1}: ${gradeData.reason}`);
        }
        const avg = total / qas.length;
        out.push({ cand, score: avg, details: reasons.slice(0, 3).join(" \n") });
        setResults([...out].sort((a, b) => b.score - a.score));
      }
      setProgress("Done.");
    } catch (e: any) {
      alert(e?.message || "Optimization failed");
    } finally {
      setRunning(false);
    }
  }

  function applyTopCandidate() {
    if (!docs.trim() || results.length === 0) return alert("Run optimization first.");
    const top = results[0];
    const sizeTok = top.cand.sizeT;
    const overlapTok = top.cand.overlapT;
    try {
      localStorage.setItem("rag_import_docs", docs);
      // Pass sliding window tokens so pages configure their chunkers
      localStorage.setItem(
        "rag_import_chunk_cfg",
        JSON.stringify({ useSliding: true, size: sizeTok, overlap: overlapTok })
      );
    } catch {}
    const route =
      target === "native" ? "/native" :
      target === "advanced" ? "/advanced" :
      target === "modular" ? "/modular" :
      target === "enterprise" ? "/enterprise" :
      target === "kg" ? "/kg" :
      "/multihop";
    window.location.href = route;
  }

  const suggested = React.useMemo(() => suggestWindowParams(docs.split(/\n\s*\n/g).filter(Boolean)), [docs]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Chunk Optimizer</h1>
      <p className="text-neutral-700 max-w-3xl">
        Generate Q&A with GPT, evaluate retrieval + answers across chunking parameters, and pick a recommended window size/overlap.
      </p>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <UploadBox onText={(text) => setDocs((d) => (d ? d + "\n\n" + text : text))} />
          <label className="block text-sm font-medium">Documents</label>
          <textarea
            value={docs}
            onChange={(e) => setDocs(e.target.value)}
            rows={12}
            className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 font-mono text-sm"
          />

          <div className="flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              QAs
              <input type="number" value={nQAs} min={1} max={12} className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" onChange={(e) => setNQAs(parseInt(e.target.value || "5", 10))} />
            </label>
            <button onClick={generateQAs} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={generating || !docs.trim()}>
              {generating ? "Generating…" : "Generate QAs with GPT"}
            </button>
          </div>

          <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-white dark:bg-neutral-900 text-sm max-h-56 overflow-auto">
            {qas.length === 0 ? (
              <div className="text-neutral-500">No QAs yet.</div>
            ) : (
              qas.map((qa, i) => (
                <div key={i} className="mb-3">
                  <div className="font-medium">Q{i + 1}: {qa.question}</div>
                  <div className="text-neutral-700 dark:text-neutral-300">A: {qa.answer}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label className="flex items-center gap-2">
              Sizes (tokens)
              <input value={sizes} onChange={(e) => setSizes(e.target.value)} className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" />
            </label>
            <label className="flex items-center gap-2">
              Overlaps (tokens)
              <input value={overlaps} onChange={(e) => setOverlaps(e.target.value)} className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" />
            </label>
            <label className="flex items-center gap-2">
              Top K
              <input type="number" value={k} min={1} className="w-20 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-1" onChange={(e) => setK(parseInt(e.target.value || "3", 10))} />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useMMR} onChange={(e) => setUseMMR(e.target.checked)} />
              Use MMR
              {useMMR && (
                <>
                  <span>λ</span>
                  <input type="range" min={0} max={1} step={0.05} value={lambda} onChange={(e) => setLambda(parseFloat(e.target.value))} />
                  <span>{lambda.toFixed(2)}</span>
                </>
              )}
            </label>
          </div>
          <div className="text-xs text-neutral-600 dark:text-neutral-400">Suggestion: size≈{suggested.size} chars, overlap≈{suggested.overlap} chars (≈200t / 64t)</div>
          <button onClick={runOptimization} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={running || qas.length === 0}>
            {running ? "Optimizing…" : "Run Optimization"}
          </button>

          {progress && <div className="text-xs text-neutral-600 dark:text-neutral-400">{progress}</div>}

          {results.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium">Results</div>
              <div className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left border-b border-neutral-200 dark:border-neutral-700">
                      <th className="p-2">Chunk Size (t)</th>
                      <th className="p-2">Overlap (t)</th>
                      <th className="p-2">Avg Score</th>
                      <th className="p-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r, i) => (
                      <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
                        <td className="p-2">{r.cand.sizeT}</td>
                        <td className="p-2">{r.cand.overlapT}</td>
                        <td className="p-2">{r.score.toFixed(2)}</td>
                        <td className="p-2 text-neutral-600 dark:text-neutral-400">{r.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-sm">Recommended: {results[0].cand.sizeT}t size, {results[0].cand.overlapT}t overlap</div>
            </div>
          )}
        </div>
      </div>

      {results.length > 0 && (
        <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-4 bg-white dark:bg-neutral-900 flex items-center gap-3">
          <div className="text-sm">
            <div className="font-medium">Best Candidate</div>
            <div className="text-neutral-700 dark:text-neutral-300">
              size≈{results[0].cand.sizeT}t, overlap≈{results[0].cand.overlapT}t, score {(results[0].score * 100).toFixed(0)}%
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <label className="text-sm">Apply to</label>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as any)}
              className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 text-sm"
            >
              <option value="native">Native RAG</option>
              <option value="advanced">Advanced RAG</option>
              <option value="modular">Modular RAG</option>
              <option value="enterprise">Enterprise RAG</option>
              <option value="kg">Knowledge Graph</option>
              <option value="multihop">Multi‑Hop</option>
            </select>
            <button onClick={applyTopCandidate} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black">
              Use Best Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
