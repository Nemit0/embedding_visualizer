/**
 * BM25 (Best Matching 25) - sparse keyword-based retrieval algorithm
 * Based on Okapi BM25 ranking function
 */

export interface BM25Params {
  k1?: number; // term frequency saturation parameter (typical: 1.2-2.0)
  b?: number; // length normalization parameter (typical: 0.75)
}

export interface BM25Document {
  tokens: string[];
  id: number;
}

export class BM25 {
  private documents: BM25Document[] = [];
  private avgDocLength = 0;
  private docFreq = new Map<string, number>(); // how many docs contain each term
  private idf = new Map<string, number>(); // inverse document frequency
  private k1: number;
  private b: number;

  constructor(params: BM25Params = {}) {
    this.k1 = params.k1 ?? 1.5;
    this.b = params.b ?? 0.75;
  }

  /**
   * Tokenize text into terms (simple whitespace + lowercase + basic cleaning)
   */
  static tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ") // remove punctuation
      .split(/\s+/)
      .filter((t) => t.length > 1); // remove single chars
  }

  /**
   * Build the BM25 index from documents
   */
  fit(documents: string[]): void {
    this.documents = documents.map((doc, id) => ({
      tokens: BM25.tokenize(doc),
      id,
    }));

    // Calculate average document length
    const totalLength = this.documents.reduce((sum, doc) => sum + doc.tokens.length, 0);
    this.avgDocLength = totalLength / this.documents.length;

    // Calculate document frequency for each term
    this.docFreq.clear();
    for (const doc of this.documents) {
      const uniqueTerms = new Set(doc.tokens);
      for (const term of uniqueTerms) {
        this.docFreq.set(term, (this.docFreq.get(term) || 0) + 1);
      }
    }

    // Calculate IDF for each term
    const N = this.documents.length;
    this.idf.clear();
    for (const [term, df] of this.docFreq.entries()) {
      // IDF = log((N - df + 0.5) / (df + 0.5) + 1)
      this.idf.set(term, Math.log((N - df + 0.5) / (df + 0.5) + 1));
    }
  }

  /**
   * Score a single document against a query
   */
  private scoreDocument(doc: BM25Document, queryTerms: string[]): number {
    const docLength = doc.tokens.length;
    const termFreq = new Map<string, number>();

    // Count term frequencies in document
    for (const term of doc.tokens) {
      termFreq.set(term, (termFreq.get(term) || 0) + 1);
    }

    let score = 0;
    for (const term of queryTerms) {
      const tf = termFreq.get(term) || 0;
      if (tf === 0) continue;

      const idf = this.idf.get(term) || 0;
      const numerator = tf * (this.k1 + 1);
      const denominator = tf + this.k1 * (1 - this.b + this.b * (docLength / this.avgDocLength));

      score += idf * (numerator / denominator);
    }

    return score;
  }

  /**
   * Search and return top-k documents with scores
   */
  search(query: string, k: number = 10): { index: number; score: number }[] {
    const queryTerms = BM25.tokenize(query);
    const scores = this.documents.map((doc) => ({
      index: doc.id,
      score: this.scoreDocument(doc, queryTerms),
    }));

    scores.sort((a, b) => b.score - a.score);
    return scores.slice(0, Math.min(k, scores.length));
  }

  /**
   * Get BM25 scores for all documents (useful for hybrid search)
   */
  getScores(query: string): number[] {
    const queryTerms = BM25.tokenize(query);
    return this.documents.map((doc) => this.scoreDocument(doc, queryTerms));
  }
}

/**
 * Hybrid search combining dense (cosine) and sparse (BM25) retrieval
 */
export function hybridSearch(
  query: string,
  denseScores: number[], // cosine similarity scores from embeddings
  bm25: BM25,
  k: number = 10,
  alpha: number = 0.5 // weight for dense (1-alpha for sparse)
): { index: number; score: number; denseScore: number; sparseScore: number }[] {
  const sparseScores = bm25.getScores(query);

  // Normalize scores to [0, 1] range
  const maxDense = Math.max(...denseScores);
  const minDense = Math.min(...denseScores);
  const maxSparse = Math.max(...sparseScores);
  const minSparse = Math.min(...sparseScores);

  const normDense = denseScores.map((s) =>
    maxDense > minDense ? (s - minDense) / (maxDense - minDense) : 0
  );
  const normSparse = sparseScores.map((s) =>
    maxSparse > minSparse ? (s - minSparse) / (maxSparse - minSparse) : 0
  );

  // Combine scores
  const combined = normDense.map((d, i) => ({
    index: i,
    score: alpha * d + (1 - alpha) * normSparse[i],
    denseScore: denseScores[i],
    sparseScore: sparseScores[i],
  }));

  combined.sort((a, b) => b.score - a.score);
  return combined.slice(0, Math.min(k, combined.length));
}
