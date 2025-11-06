export default function Home() {
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-semibold">RAG Visualizer</h1>
      <p className="text-neutral-700 max-w-3xl">
        Explore Retrieval-Augmented Generation (RAG) from first principles to
        advanced techniques. Paste documents, generate embeddings with the
        OpenAI API, visualize them in 3D, and run queries to see how retrieval
        affects answers.
      </p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <a
          href="/native"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Native RAG →</h2>
          <p className="text-sm text-neutral-600">
            Simple chunking + embeddings + cosine similarity + answer.
          </p>
        </a>
        <a
          href="/advanced"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Advanced RAG →</h2>
          <p className="text-sm text-neutral-600">
            Overlap, MMR diversification, and adjustable retriever knobs.
          </p>
        </a>
        <a
          href="/modular"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Modular RAG →</h2>
          <p className="text-sm text-neutral-600">
            Compose a pipeline from pluggable steps with clear I/O.
          </p>
        </a>
        <a
          href="/enterprise"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Enterprise RAG →</h2>
          <p className="text-sm text-neutral-600">
            Hybrid Search (Dense + BM25), HyDE, Citations, RAGAS evaluation, Semantic Caching.
          </p>
        </a>
        <a
          href="/kg"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Knowledge Graph →</h2>
          <p className="text-sm text-neutral-600">
            Extract entities and relationships, visualize as a graph, and query with natural language.
          </p>
        </a>
        <a
          href="/optimize"
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 hover:shadow-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
        >
          <h2 className="font-medium mb-1">Optimization →</h2>
          <p className="text-sm text-neutral-600">
            Hyperparameter tuning, query optimization, and performance analysis.
          </p>
        </a>
      </div>
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 max-w-3xl">
        <h3 className="font-medium mb-2">Setup</h3>
        <ol className="list-decimal list-inside text-sm text-neutral-700 space-y-1">
          <li>Create <code>.env.local</code> at the project root.</li>
          <li>
            Add <code>OPENAI_API_KEY=...</code> (an API key with access to
            embeddings and chat).
          </li>
          <li>Run <code>npm run dev</code> from the project root.</li>
        </ol>
      </div>
    </div>
  );
}

