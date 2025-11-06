/**
 * Modular RAG Pipeline Framework
 * Allows swapping components: retriever, reranker, generator, etc.
 */

export interface PipelineContext {
  query: string;
  documents?: string[];
  embeddings?: number[][];
  retrievedIndices?: number[];
  retrievedDocs?: string[];
  answer?: string;
  metadata?: Record<string, any>;
}

export interface PipelineStep {
  name: string;
  execute(context: PipelineContext): Promise<PipelineContext>;
}

/**
 * Main pipeline orchestrator
 */
export class RAGPipeline {
  private steps: PipelineStep[] = [];

  addStep(step: PipelineStep): this {
    this.steps.push(step);
    return this;
  }

  async execute(initialContext: PipelineContext): Promise<PipelineContext> {
    let context = { ...initialContext };

    for (const step of this.steps) {
      console.log(`Executing step: ${step.name}`);
      context = await step.execute(context);
    }

    return context;
  }

  getSteps(): string[] {
    return this.steps.map((s) => s.name);
  }
}

/**
 * Example pipeline steps (each is swappable)
 */

// Query transformation step
export class QueryTransformStep implements PipelineStep {
  name = "QueryTransform";

  constructor(
    private transformFn: (query: string) => Promise<string>
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    const transformedQuery = await this.transformFn(context.query);
    return {
      ...context,
      query: transformedQuery,
      metadata: {
        ...context.metadata,
        originalQuery: context.query,
      },
    };
  }
}

// Dense retrieval step
export class DenseRetrievalStep implements PipelineStep {
  name = "DenseRetrieval";

  constructor(
    private retrieveFn: (query: string, embeddings: number[][], k: number) => Promise<number[]>,
    private k: number = 10
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    if (!context.embeddings) {
      throw new Error("DenseRetrievalStep requires embeddings in context");
    }

    const indices = await this.retrieveFn(context.query, context.embeddings, this.k);

    return {
      ...context,
      retrievedIndices: indices,
      retrievedDocs: context.documents
        ? indices.map((i) => context.documents![i])
        : undefined,
    };
  }
}

// Sparse retrieval step (BM25)
export class SparseRetrievalStep implements PipelineStep {
  name = "SparseRetrieval";

  constructor(
    private bm25SearchFn: (query: string, k: number) => Promise<number[]>,
    private k: number = 10
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    const indices = await this.bm25SearchFn(context.query, this.k);

    return {
      ...context,
      retrievedIndices: indices,
      retrievedDocs: context.documents
        ? indices.map((i) => context.documents![i])
        : undefined,
    };
  }
}

// Hybrid retrieval step
export class HybridRetrievalStep implements PipelineStep {
  name = "HybridRetrieval";

  constructor(
    private hybridFn: (query: string, k: number, alpha: number) => Promise<number[]>,
    private k: number = 10,
    private alpha: number = 0.5
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    const indices = await this.hybridFn(context.query, this.k, this.alpha);

    return {
      ...context,
      retrievedIndices: indices,
      retrievedDocs: context.documents
        ? indices.map((i) => context.documents![i])
        : undefined,
    };
  }
}

// Re-ranking step
export class RerankStep implements PipelineStep {
  name = "Rerank";

  constructor(
    private rerankFn: (
      query: string,
      docs: string[],
      indices: number[]
    ) => Promise<number[]>,
    private topK?: number
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    if (!context.retrievedIndices || !context.documents) {
      return context; // skip if no retrieval done yet
    }

    const rerankedIndices = await this.rerankFn(
      context.query,
      context.documents,
      context.retrievedIndices
    );

    const finalIndices = this.topK
      ? rerankedIndices.slice(0, this.topK)
      : rerankedIndices;

    return {
      ...context,
      retrievedIndices: finalIndices,
      retrievedDocs: context.documents
        ? finalIndices.map((i) => context.documents![i])
        : undefined,
      metadata: {
        ...context.metadata,
        reranked: true,
      },
    };
  }
}

// Generation step
export class GenerationStep implements PipelineStep {
  name = "Generation";

  constructor(
    private generateFn: (query: string, context: string[]) => Promise<string>
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    if (!context.retrievedDocs) {
      throw new Error("GenerationStep requires retrieved documents");
    }

    const answer = await this.generateFn(context.query, context.retrievedDocs);

    return {
      ...context,
      answer,
    };
  }
}

// Evaluation step
export class EvaluationStep implements PipelineStep {
  name = "Evaluation";

  constructor(
    private evaluateFn: (
      query: string,
      answer: string,
      context: string[]
    ) => Promise<Record<string, number>>
  ) {}

  async execute(context: PipelineContext): Promise<PipelineContext> {
    if (!context.answer || !context.retrievedDocs) {
      return context;
    }

    const metrics = await this.evaluateFn(
      context.query,
      context.answer,
      context.retrievedDocs
    );

    return {
      ...context,
      metadata: {
        ...context.metadata,
        evaluationMetrics: metrics,
      },
    };
  }
}

/**
 * Pre-built pipeline configurations
 */
export class PipelineFactory {
  static createBasicRAG(
    retrieveFn: (q: string, embs: number[][], k: number) => Promise<number[]>,
    generateFn: (q: string, ctx: string[]) => Promise<string>
  ): RAGPipeline {
    return new RAGPipeline()
      .addStep(new DenseRetrievalStep(retrieveFn, 5))
      .addStep(new GenerationStep(generateFn));
  }

  static createAdvancedRAG(
    hybridFn: (q: string, k: number, alpha: number) => Promise<number[]>,
    rerankFn: (q: string, docs: string[], indices: number[]) => Promise<number[]>,
    generateFn: (q: string, ctx: string[]) => Promise<string>
  ): RAGPipeline {
    return new RAGPipeline()
      .addStep(new HybridRetrievalStep(hybridFn, 20, 0.5))
      .addStep(new RerankStep(rerankFn, 5))
      .addStep(new GenerationStep(generateFn));
  }

  static createEvaluatedRAG(
    retrieveFn: (q: string, embs: number[][], k: number) => Promise<number[]>,
    generateFn: (q: string, ctx: string[]) => Promise<string>,
    evaluateFn: (q: string, a: string, ctx: string[]) => Promise<Record<string, number>>
  ): RAGPipeline {
    return new RAGPipeline()
      .addStep(new DenseRetrievalStep(retrieveFn, 5))
      .addStep(new GenerationStep(generateFn))
      .addStep(new EvaluationStep(evaluateFn));
  }
}
