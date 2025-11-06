"use client";
import React from "react";
import UploadBox from "@/components/UploadBox";
import { slidingWindowChunk, simpleParagraphChunk, type Chunk } from "@/lib/chunk";
import dynamic from "next/dynamic";
import ClientOnly from "@/components/ClientOnly";
import ChatPanel from "@/components/ChatPanel";
import { RelationNormalizer } from "@/lib/relationSchema";
import { EntityLinker } from "@/lib/entityLinking";
import { describeGraphSchema } from "@/lib/cypherGen";

const ForceGraph2D = dynamic<any>(() => import("react-force-graph-2d"), {
  ssr: false,
  loading: () => null,
});

type GraphNode = { id: string; label: string; degree?: number; type?: string };
type GraphLink = {
  source: string;
  target: string;
  label: string; // canonicalized relation
  confidence: number;
  subjectType?: string;
  objectType?: string;
  sourceIndex?: number;
  sourceText?: string;
};

export default function KGPage() {
  const [docs, setDocs] = React.useState<string>("");
  const [useSliding, setUseSliding] = React.useState(true);
  const [size, setSize] = React.useState(220);
  const [overlap, setOverlap] = React.useState(80);
  const [chunks, setChunks] = React.useState<Chunk[]>([]);
  const [graph, setGraph] = React.useState<{ nodes: GraphNode[]; links: GraphLink[] }>({ nodes: [], links: [] });
  const [busy, setBusy] = React.useState(false);
  const [selected, setSelected] = React.useState<GraphNode | null>(null);
  const [filter, setFilter] = React.useState("");
  const [nodeEmb, setNodeEmb] = React.useState<number[][]>([]);
  const [q, setQ] = React.useState("");
  const [k, setK] = React.useState(5);
  const [depth, setDepth] = React.useState(1);
  

  // NL -> Cypher state
  const [nlQuery, setNlQuery] = React.useState("");
  const [cypher, setCypher] = React.useState("");
  const [cypherExplanation, setCypherExplanation] = React.useState("");
  const [cypherBusy, setCypherBusy] = React.useState(false);

  function canonical(s: string) {
    return s.trim().toLowerCase();
  }

  function mergeTriples(triples: Array<{
    subject: string;
    relation: string;
    object: string;
    confidence: number;
    subjectType?: string;
    objectType?: string;
    sourceIndex?: number;
    sourceText?: string;
  }>) {
    const nodeMap = new Map<string, GraphNode>();
    const links: GraphLink[] = [];
    const normalizer = new RelationNormalizer();
    const linker = new EntityLinker();

    for (const tr of triples) {
      const subj = linker.link(tr.subject, tr.subjectType);
      const obj = linker.link(tr.object, tr.objectType);
      const rel = normalizer.canonicalize(tr.relation);

      if (!nodeMap.has(subj.canonicalId)) {
        nodeMap.set(subj.canonicalId, {
          id: subj.canonicalId,
          label: subj.canonicalName,
          type: tr.subjectType,
        });
      }
      if (!nodeMap.has(obj.canonicalId)) {
        nodeMap.set(obj.canonicalId, {
          id: obj.canonicalId,
          label: obj.canonicalName,
          type: tr.objectType,
        });
      }

      links.push({
        source: subj.canonicalId,
        target: obj.canonicalId,
        label: rel,
        confidence: tr.confidence,
        subjectType: tr.subjectType,
        objectType: tr.objectType,
        sourceIndex: tr.sourceIndex,
        sourceText: tr.sourceText,
      });
    }
    const nodes = Array.from(nodeMap.values());
    // compute degrees
    const deg = new Map<string, number>();
    for (const l of links) {
      deg.set(String(l.source), (deg.get(String(l.source)) || 0) + 1);
      deg.set(String(l.target), (deg.get(String(l.target)) || 0) + 1);
    }
    nodes.forEach((n) => (n.degree = deg.get(n.id) || 0));
    return { nodes, links };
  }

  async function buildKG() {
    setBusy(true);
    setSelected(null);
    try {
      const docList = docs.split(/\n\s*\n/g).map((d) => d.trim()).filter(Boolean);
      const ch = useSliding ? slidingWindowChunk(docList, { size, overlap }) : simpleParagraphChunk(docList);
      setChunks(ch);
      const resp = await fetch("/api/kg/extract-enhanced", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ch.map((c) => c.text) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Extraction failed");
      const triples = (data.triplesByText as any[]).flat();
      const g = mergeTriples(triples);
      setGraph(g);
      // Embed node labels for later retrieval
      const embResp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: g.nodes.map((n) => n.label) }),
      });
      const embData = await embResp.json();
      if (!embResp.ok) throw new Error(embData.error || "Node embeddings failed");
      setNodeEmb(embData.embeddings || []);
    } catch (e: any) {
      alert(e?.message || "Failed to build KG");
    } finally {
      setBusy(false);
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

  const filteredGraph = React.useMemo(() => {
    if (!filter.trim()) return graph;
    const f = filter.toLowerCase();
    const nodes = graph.nodes.filter((n) => n.label.toLowerCase().includes(f));
    const idset = new Set(nodes.map((n) => n.id));
    const links = graph.links.filter((l) => idset.has(String(l.source)) || idset.has(String(l.target)));
    // ensure referenced nodes exist
    const keepIds = new Set<string>();
    links.forEach((l) => { keepIds.add(String(l.source)); keepIds.add(String(l.target)); });
    const finalNodes = graph.nodes.filter((n) => keepIds.has(n.id));
    return { nodes: finalNodes, links };
  }, [graph, filter]);

  function cosine(a: number[], b: number[]) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i]*a[i]; nb += b[i]*b[i]; }
    if (!na || !nb) return 0;
    return dot / Math.sqrt(na * nb);
  }

  async function askViaGraph() {
    try {
      if (!q.trim() || graph.nodes.length === 0 || nodeEmb.length === 0) return;
      const qEmbResp = await fetch("/api/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: [q] }),
      });
      const qEmbData = await qEmbResp.json();
      if (!qEmbResp.ok) throw new Error(qEmbData.error || "Query embedding failed");
      const qv = qEmbData.embeddings[0] as number[];

      // rank nodes by similarity
      const scores = nodeEmb.map((v, i) => ({ i, s: cosine(qv, v) }));
      scores.sort((a, b) => b.s - a.s);
      const top = scores.slice(0, Math.min(k, scores.length)).map((x) => x.i);
      // expand neighbors
      const idset = new Set(top.map((i) => graph.nodes[i].id));
      if (depth > 0) {
        for (let d = 0; d < depth; d++) {
          for (const l of graph.links) {
            if (idset.has(String(l.source)) || idset.has(String(l.target))) {
              idset.add(String(l.source));
              idset.add(String(l.target));
            }
          }
        }
      }
      // build context from links touching idset
      const contextLinks = graph.links.filter((l) => idset.has(String(l.source)) || idset.has(String(l.target)));
      const context = contextLinks
        .slice(0, 60)
        .map((l) => {
          const s = graph.nodes.find((n) => n.id === String(l.source))?.label || String(l.source);
          const o = graph.nodes.find((n) => n.id === String(l.target))?.label || String(l.target);
          return `(${s}) -[${l.label}]-> (${o})`;
        })
        .join("\n");

      const ansResp = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, context }),
      });
      const ansData = await ansResp.json();
      if (!ansResp.ok) throw new Error(ansData.error || "Answer failed");
    } catch (e: any) {
      alert(e?.message || "Graph QA failed");
    } finally {
      
    }
  }

  // ChatPanel integration for graph QA
  async function askChat(queryText: string): Promise<{ context?: string; answer?: string }> {
    if (graph.nodes.length === 0 || nodeEmb.length === 0) throw new Error("Build the Knowledge Graph first");
    try {
      // Embed query
      const qEmbResp = await fetch("/api/embeddings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texts: [queryText] }) });
      const qEmbData = await qEmbResp.json();
      if (!qEmbResp.ok) throw new Error(qEmbData.error || "Query embedding failed");
      const qv = qEmbData.embeddings[0] as number[];

      // Rank nodes by similarity
      const scores = nodeEmb.map((v, i) => ({ i, s: cosine(qv, v) }));
      scores.sort((a, b) => b.s - a.s);
      const top = scores.slice(0, Math.min(k, scores.length)).map((x) => x.i);
      // Expand neighbors up to depth
      const idset = new Set(top.map((i) => graph.nodes[i].id));
      if (depth > 0) {
        for (let d = 0; d < depth; d++) {
          for (const l of graph.links) {
            if (idset.has(String(l.source)) || idset.has(String(l.target))) {
              idset.add(String(l.source));
              idset.add(String(l.target));
            }
          }
        }
      }
      const contextLinks = graph.links.filter((l) => idset.has(String(l.source)) || idset.has(String(l.target)));
      const context = contextLinks.slice(0, 60).map((l) => {
        const s = graph.nodes.find((n) => n.id === String(l.source))?.label || String(l.source);
        const o = graph.nodes.find((n) => n.id === String(l.target))?.label || String(l.target);
        return `(${s}) -[${l.label}]-> (${o})`;
      }).join("\n");

      const ansResp = await fetch("/api/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: queryText, context }) });
      const ansData = await ansResp.json();
      if (!ansResp.ok) throw new Error(ansData.error || "Answer failed");
      return { context, answer: ansData.answer };
    } catch (e: any) {
      throw e;
    }
  }

  async function generateCypher() {
    try {
      if (!nlQuery.trim() || graph.nodes.length === 0) return;
      setCypher("");
      setCypherExplanation("");
      setCypherBusy(true);
      // Build a simple schema description from current graph
      const nodeTypes = Array.from(new Set(graph.nodes.map((n) => n.type || "Entity")));
      const relTypes = Array.from(new Set(graph.links.map((l) => l.label.toUpperCase())));
      const schema = describeGraphSchema(nodeTypes, relTypes);
      const res = await fetch("/api/cypher/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: nlQuery, graphSchema: schema }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cypher generation failed");
      const cy = data.cypher as string;
      setCypher(cy);

      // Execute against in-memory graph (mock) via client-side stub
      // For now, just pass results back to server to explain
      const explainResp = await fetch("/api/cypher/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: nlQuery, cypherQuery: cy, results: graph }),
      });
      const explainData = await explainResp.json();
      if (explainResp.ok) setCypherExplanation(explainData.explanation || "");
    } catch (e: any) {
      alert(e?.message || "Failed to generate Cypher");
    } finally {
      setCypherBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Knowledge Graph</h1>
      <p className="text-neutral-700 max-w-3xl">
        Build a knowledge-graph from your documents. We extract entities and relations with GPT, merge into a graph, and let you explore it.
      </p>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="space-y-3 md:col-span-1">
          <div className="min-h-[420px]">
            <ChatPanel onAsk={askChat} title="Chat (Graph QA)" placeholder="Ask a question over the graph…" />
          </div>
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
          <button onClick={buildKG} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={busy || !docs.trim()}>
            {busy ? "Extracting…" : "Build Knowledge Graph"}
          </button>
          <div className="text-xs text-neutral-600 dark:text-neutral-400">Nodes: {graph.nodes.length} | Links: {graph.links.length}</div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Filter nodes</label>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2 text-sm" placeholder="Type to filter by name" />
          </div>
          {selected && (
            <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 bg-white dark:bg-neutral-900 text-sm">
              <div className="font-medium mb-1">{selected.label}</div>
              <div className="text-neutral-600 dark:text-neutral-400">Degree: {selected.degree ?? 0}</div>
            </div>
          )}
        </div>

        <div className="md:col-span-2">
          <div className="relative group rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900" style={{ height: 540 }}>
            <ClientOnly>
              {/* @ts-ignore - dynamic import types */}
              {filteredGraph.nodes.length > 0 ? (
                <ForceGraph2D
                  graphData={filteredGraph}
                  nodeLabel={(n: any) => n.label}
                  linkLabel={(l: any) => `${l.label} (${(l.confidence * 100).toFixed(0)}%)`}
                  nodeAutoColorBy="group"
                  nodeRelSize={6}
                  onNodeClick={(n: any) => setSelected({ id: n.id, label: n.label, degree: n.degree })}
                  linkDirectionalArrowLength={6}
                  linkDirectionalParticles={2}
                  linkDirectionalParticleWidth={1}
                />
              ) : null}
            </ClientOnly>
            {filteredGraph.nodes.length === 0 && (
              <div className="absolute inset-0 flex items-start justify-start p-3 pointer-events-none opacity-0 group-hover:opacity-100 transition">
                <div className="px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white/90 dark:bg-neutral-900/80 text-neutral-800 dark:text-neutral-100 backdrop-blur-sm shadow-sm">
                  Build the Knowledge Graph first to visualize
                </div>
              </div>
            )}
          </div>
          <div className="grid md:grid-cols-2 gap-4 mt-4 hidden">
            <div className="space-y-2 md:col-span-2">
              <label className="block text-sm font-medium">Graph Query (NL → Cypher)</label>
              <div className="flex items-center gap-2">
                <input
                  value={nlQuery}
                  onChange={(e) => setNlQuery(e.target.value)}
                  className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 p-2"
                  placeholder="e.g., Who founded Apple?"
                />
                <button onClick={generateCypher} className="px-3 py-2 rounded bg-black text-white dark:bg-white dark:text-black disabled:opacity-50" disabled={cypherBusy || graph.nodes.length === 0}>
                  {cypherBusy ? "Generating…" : "Generate Cypher"}
                </button>
              </div>
              {cypher && (
                <div className="text-xs">
                  <div className="font-medium">Cypher</div>
                  <pre className="whitespace-pre-wrap rounded border border-neutral-200 dark:border-neutral-700 p-2 text-[11px]">{cypher}</pre>
                </div>
              )}
              {cypherExplanation && (
                <div className="text-xs">
                  <div className="font-medium">Explanation</div>
                  <div className="rounded border border-neutral-200 dark:border-neutral-700 p-2 whitespace-pre-wrap">{cypherExplanation}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

