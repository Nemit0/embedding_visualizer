RAG & Knowledge Graph Visualizer (Next.js + OpenAI)
===================================================

Interactive playground to visualize embeddings and explore state-of-the-art RAG pipelines and Knowledge Graphs:

- **Native RAG**: paragraph chunking, embeddings, cosine similarity, and answering.
- **Advanced RAG**: sliding window + overlap, MMR diversification, tunable knobs.
- **Modular RAG**: pipeline builder with pluggable steps.
- **Enterprise RAG**: Hybrid Search (Dense + BM25), HyDE, Citations, RAGAS evaluation, Semantic Caching.
- **Knowledge Graph**: extract entities/relations with provenance, visualize, and query via graph context.
- **Optimization**: hyperparameter tuning and performance analysis.

Getting Started
---------------

1. Copy `.env.local.example` to `.env.local` and set your OpenAI key.

```
OPENAI_API_KEY=sk-...
```

2. Install dependencies

```
npm install
```

3. Run the dev server:

```
npm run dev
```

4. Open http://localhost:3000 and explore the sections.

Notes
-----

- Embeddings: `text-embedding-3-small` by default.
- Answering: chat completions with `gpt-4o-mini` (temperature 0.2).
- 3D embedding views via PCA and react-three-fiber.
- No persistence: the vector index and graph live in page state. Refresh to reset.

Features
--------

### 1. Native RAG (`/native`)
Simple Retrieval-Augmented Generation with:
- Paragraph-based text chunking
- OpenAI embeddings (`text-embedding-3-small`)
- Cosine similarity retrieval
- GPT-4o-mini answer generation
- 3D visualization of embedding space via PCA

### 2. Advanced RAG (`/advanced`)
Enhanced retrieval with:
- Sliding window chunking with configurable overlap
- MMR (Maximal Marginal Relevance) for diversity
- Adjustable top-K and diversity parameters
- 2D/3D scatter plots with query visualization

### 3. Modular RAG (`/modular`)
Composable pipeline architecture:
- Pluggable pipeline steps with clear I/O contracts
- Pre-built components: Query Transform, Dense Retrieval, Sparse Retrieval, Hybrid Search, Re-ranking, Generation, Evaluation
- Mix and match retrieval strategies
- See [lib/pipeline.ts](lib/pipeline.ts) for implementation

### 4. Enterprise RAG (`/enterprise`)
State-of-the-art RAG with:
- **Hybrid Search**: Combines dense (vector) + sparse (BM25) retrieval with configurable alpha weighting
- **HyDE**: Hypothetical Document Embeddings for improved retrieval
- **LLM Re-ranking (optional)**: Re-rank top-N candidates with an LLM relevance scorer
- **Citation-based Prompting**: LLM generates answers with [number] citations (API route-enforced)
- **RAGAS Evaluation**: Automatic evaluation of faithfulness, answer relevancy, context relevancy, recall, and precision
- **Semantic Caching**: Cache similar queries by embedding similarity (configurable threshold and TTL)
- Real-time cache statistics and metrics display

### 5. Knowledge Graph (`/kg`)
Entity-relation extraction and graph-based QA:
- GPT-powered triple extraction (subject-predicate-object)
- Entity linking and disambiguation (see [lib/entityLinking.ts](lib/entityLinking.ts))
- Relation ontology normalization (see [lib/relationSchema.ts](lib/relationSchema.ts))
- Source provenance tracking for all triples
- Interactive force-directed graph visualization
- Natural language to Cypher query generation (see [lib/cypherGen.ts](lib/cypherGen.ts))
- Multi-hop reasoning with Self-Ask pattern (see [lib/multiHop.ts](lib/multiHop.ts))
- Graph-context-based answer generation

New in KG UI:
- Uses enhanced extraction with entity types + provenance
- Applies relation normalization and entity linking client-side
- NL → Cypher panel (server API) to generate a Cypher query and explanation

### 6. Optimization (`/optimize`)
Hyperparameter tuning and performance analysis:
- Chunk size and overlap optimization
- Top-K and diversity parameter tuning
- Retrieval quality metrics
- Performance benchmarking

## Library Reference

### Core RAG Libraries

**[lib/bm25.ts](lib/bm25.ts)** - Sparse retrieval and hybrid search
```typescript
import { BM25, hybridSearch } from "@/lib/bm25";

// Build BM25 index
const bm25 = new BM25();
bm25.fit(documents);

// Hybrid search (dense + sparse)
const results = hybridSearch(
  query,
  denseScores,
  bm25,
  k = 10,
  alpha = 0.5  // 0 = pure BM25, 1 = pure dense
);
```

**[lib/hyde.ts](lib/hyde.ts)** - Hypothetical Document Embeddings
```typescript
import { generateHypotheticalDocument } from "@/lib/hyde";

const hydeDoc = await generateHypotheticalDocument(query, apiKey);
// Use hydeDoc instead of query for embedding
```

**[lib/rerank.ts](lib/rerank.ts)** - Re-ranking utilities
```typescript
import { rerankWithLLM, reciprocalRankFusion } from "@/lib/rerank";

// LLM-based re-ranking
const reranked = await rerankWithLLM(query, documents, indices, apiKey);

// Rank fusion from multiple retrievers
const fused = reciprocalRankFusion([ranking1, ranking2], k = 60);
```

**[lib/semanticCache.ts](lib/semanticCache.ts)** - Query caching by similarity
```typescript
import { SemanticCache } from "@/lib/semanticCache";

const cache = new SemanticCache(
  maxSize = 50,
  similarityThreshold = 0.92,
  ttlSeconds = 30
);

// Check cache
const cached = cache.get(queryEmbedding);
if (cached) return cached.response;

// Store result
cache.set(query, queryEmbedding, response);
```

**[lib/evaluation.ts](lib/evaluation.ts)** - RAGAS evaluation framework
```typescript
import { evaluateRAG } from "@/lib/evaluation";

const evaluation = await evaluateRAG(
  question,
  answer,
  context,
  apiKey,
  groundTruth?  // optional
);

// evaluation.metrics contains:
// - faithfulness: answer supported by context
// - answerRelevancy: answer addresses question
// - contextRelevancy: context is relevant
// - contextRecall: all needed info retrieved
// - contextPrecision: context is focused
```

**[lib/prompts.ts](lib/prompts.ts)** - Enhanced prompting strategies
```typescript
import {
  buildCitedRAGPrompt,
  buildSelfReflectivePrompt,
  buildCoTPrompt,
  buildSynthesisPrompt,
  buildGraphQAPrompt,
} from "@/lib/prompts";

// Cited RAG with [number] references
const prompt = buildCitedRAGPrompt(query, contexts, {
  requireCitations: true,
  allowUncertainty: true,
});

// Chain-of-Thought reasoning
const cotPrompt = buildCoTPrompt(query, contexts);
```

**[lib/pipeline.ts](lib/pipeline.ts)** - Modular RAG pipeline
```typescript
import {
  RAGPipeline,
  QueryTransformStep,
  HybridRetrievalStep,
  RerankStep,
  GenerationStep,
} from "@/lib/pipeline";

const pipeline = new RAGPipeline()
  .addStep(new QueryTransformStep("expand"))
  .addStep(new HybridRetrievalStep(embeddings, bm25, 0.5, 20))
  .addStep(new RerankStep(apiKey, 10))
  .addStep(new GenerationStep(apiKey));

const result = await pipeline.execute({ query, chunks, apiKey });
```

### Knowledge Graph Libraries

**[lib/entityLinking.ts](lib/entityLinking.ts)** - Entity normalization
```typescript
import { EntityLinker } from "@/lib/entityLinking";

const linker = new EntityLinker();

// Link entity mentions to canonical IDs
const entity = linker.link("Steve Jobs", "Person");
// Returns: { id: "steve_jobs", canonical: "Steve Jobs", ... }

// Merge duplicates
linker.merge("apple_inc", "apple_computer");
```

**[lib/relationSchema.ts](lib/relationSchema.ts)** - Relation ontology
```typescript
import { RelationNormalizer, RELATION_ONTOLOGY } from "@/lib/relationSchema";

const normalizer = new RelationNormalizer();

// Canonicalize relations
const canonical = normalizer.canonicalize("founded by");
// Returns: "founded_by"

// Get inverse relation
const inverse = normalizer.getInverse("founded_by");
// Returns: "founded"
```

**[lib/cypherGen.ts](lib/cypherGen.ts)** - Natural language to Cypher
```typescript
import { generateCypherQuery, CYPHER_PATTERNS } from "@/lib/cypherGen";

const cypherQuery = await generateCypherQuery(
  "Who founded Microsoft?",
  graphSchema,
  apiKey
);

// Use pre-built patterns
const query = CYPHER_PATTERNS.FIND_BY_NAME("Microsoft", "Organization");
```

**[lib/multiHop.ts](lib/multiHop.ts)** - Multi-hop reasoning
```typescript
import { selfAskWithSearch, decomposeAndRetrieve } from "@/lib/multiHop";

// Self-Ask pattern (iterative)
const result = await selfAskWithSearch(
  "What company was founded by the inventor of the iPhone?",
  retrievalFn,
  apiKey,
  maxHops = 3
);

// Decompose-then-retrieve pattern
const result2 = await decomposeAndRetrieve(complexQuery, retrievalFn, apiKey);
```

Knowledge Graph
---------------

- Build a KG from documents (paragraph or sliding window chunking).
- GPT extracts triples; we merge them into a unified graph.
- Explore in `/kg` with an interactive force graph; filter, click nodes to inspect.
- "Graph Retrieve + Answer" embeds node labels, ranks relevant nodes to a query, expands neighbors, and answers using graph edges as context.

## Architecture

### Project Structure
```
embedding_visualizer/
├── app/                    # Next.js app router pages
│   ├── native/            # Native RAG implementation
│   ├── advanced/          # Advanced RAG with MMR
│   ├── modular/           # Modular pipeline demo
│   ├── enterprise/        # Enterprise RAG with all features
│   ├── kg/                # Knowledge Graph visualization
│   ├── optimize/          # Hyperparameter tuning
│   └── api/               # API routes
│       ├── embeddings/    # OpenAI embeddings endpoint
│       ├── answer/        # Answer generation
│       └── kg/            # KG extraction endpoints
├── lib/                   # Core libraries
│   ├── bm25.ts           # BM25 sparse retrieval
│   ├── hyde.ts           # Hypothetical document embeddings
│   ├── rerank.ts         # Re-ranking utilities
│   ├── entityLinking.ts  # Entity normalization
│   ├── relationSchema.ts # Relation ontology
│   ├── cypherGen.ts      # Cypher query generation
│   ├── multiHop.ts       # Multi-hop reasoning
│   ├── evaluation.ts     # RAGAS evaluation
│   ├── semanticCache.ts  # Query caching
│   ├── pipeline.ts       # Modular RAG pipeline
│   ├── prompts.ts        # Enhanced prompting
│   ├── chunk.ts          # Text chunking strategies
│   ├── similarity.ts     # Distance metrics
│   └── math.ts           # Vector operations, PCA
├── components/            # React components
└── web/                  # Static assets
```

### Design Principles

1. **Modularity**: Each library file exports focused, composable functions
2. **Type Safety**: Full TypeScript coverage with explicit interfaces
3. **Client-Side First**: All processing happens in the browser (no backend database)
4. **API-Driven**: Leverages OpenAI API for embeddings, LLM operations, and evaluation
5. **Visualization-Centric**: Real-time 3D/2D plots for understanding retrieval

### Best Practices

**Building a Hybrid RAG System:**
```typescript
import { BM25, hybridSearch } from "@/lib/bm25";
import { generateHypotheticalDocument } from "@/lib/hyde";
import { rerankWithLLM } from "@/lib/rerank";
import { evaluateRAG } from "@/lib/evaluation";

// 1. Build indices
const bm25 = new BM25();
bm25.fit(chunks.map(c => c.text));

// 2. Optional: HyDE transformation
const actualQuery = useHyDE
  ? await generateHypotheticalDocument(query, apiKey)
  : query;

// 3. Get query embedding
const queryEmb = await getEmbedding(actualQuery);

// 4. Hybrid retrieval
const denseScores = embeddings.map(emb => cosineSim(queryEmb, emb));
const results = hybridSearch(actualQuery, denseScores, bm25, k * 2, alpha);

// 5. Optional: Re-rank
const topK = await rerankWithLLM(query, chunks, results.slice(0, 10), apiKey);

// 6. Generate answer
const context = topK.map((r, i) => `[${i+1}] ${chunks[r.index].text}`).join("\n\n");
const answer = await generateAnswer(query, context, apiKey);

// 7. Evaluate
const metrics = await evaluateRAG(query, answer, context, apiKey);
```

**Knowledge Graph with Entity Linking:**
```typescript
import { EntityLinker } from "@/lib/entityLinking";
import { RelationNormalizer } from "@/lib/relationSchema";

const linker = new EntityLinker();
const relationNorm = new RelationNormalizer();

// Extract and normalize triples
const triples = extractedTriples.map(t => ({
  subject: linker.link(t.subject, t.subjectType),
  predicate: relationNorm.canonicalize(t.predicate),
  object: linker.link(t.object, t.objectType),
  source: t.sourceText,  // provenance
}));
```

Repository
----------

- Project root is a Next.js app (app router). The `.tmp` folder is excluded via `.gitignore` and used for screenshots.
- Useful scripts:
  - `npm run dev` or `npm run dev:webpack` (if Turbopack is unstable on Windows)
  - `npm run build` then `npm start`
  - `npm run screenshot:kg` to capture `/kg` to `./.tmp/kg.png`

## Research Background

This implementation is based on two key research areas:

1. **Retrieval-Augmented Generation (RAG)**
   - Three paradigms: Native, Advanced, Modular
   - Hybrid retrieval (dense + sparse)
   - Query transformation techniques (HyDE, decomposition)
   - Multi-hop reasoning for complex questions
   - Evaluation frameworks (RAGAS)

2. **Knowledge Graph Construction from Text**
   - Entity extraction and linking
   - Relation extraction with ontology normalization
   - Provenance tracking for traceability
   - Graph-based retrieval and reasoning
   - Natural language interfaces (NL-to-Cypher)

For detailed evaluation of implementation coverage, see the initial project analysis that informed these features.

## Future Enhancements

- [ ] Coreference resolution for better entity extraction
- [ ] Graph database persistence (Neo4j integration)
- [ ] Agentic RAG with tool use
- [ ] Multi-modal RAG (text + images)
- [ ] Production deployment configuration
- [ ] Batch evaluation suite with test datasets
### 7. Multi-Hop (`/multihop`)
Self-Ask with iterative retrieval over your chunked corpus. Configure chunking and max hops; view step breakdown and final answer.
## Quick Start

- arXiv import: Search by query (supports `all:`, `ti:`, `abs:`, `au:`, `cat:`), apply results to any RAG tab or send to Optimizer.
- Optimizer: Generates Q&A, scores chunk sizes/overlaps, and can apply best settings to Advanced/Modular/KG/Multi‑Hop.
- Chat everywhere: All RAG/KG tabs use a chat panel for Q&A; legacy forms removed.
- Empty states: Graphs now hide frames when empty and show a hover hint to embed/index first.
