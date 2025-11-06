/**
 * Semantic caching for queries
 * Caches similar queries to avoid redundant LLM/retrieval calls
 */

import { cosineSim } from "./similarity";

export interface CacheEntry {
  query: string;
  queryEmbedding: number[];
  response: any;
  timestamp: number;
  hitCount: number;
}

export class SemanticCache {
  private cache: CacheEntry[] = [];
  private maxSize: number;
  private similarityThreshold: number;
  private ttlMs: number; // time to live in milliseconds

  constructor(
    maxSize: number = 100,
    similarityThreshold: number = 0.95,
    ttlMinutes: number = 60
  ) {
    this.maxSize = maxSize;
    this.similarityThreshold = similarityThreshold;
    this.ttlMs = ttlMinutes * 60 * 1000;
  }

  /**
   * Check if we have a cached response for a similar query
   */
  get(queryEmbedding: number[]): CacheEntry | null {
    const now = Date.now();

    // Remove expired entries
    this.cache = this.cache.filter((entry) => now - entry.timestamp < this.ttlMs);

    // Find most similar cached query
    let bestMatch: CacheEntry | null = null;
    let bestSimilarity = 0;

    for (const entry of this.cache) {
      const similarity = cosineSim(queryEmbedding, entry.queryEmbedding);
      if (similarity > bestSimilarity && similarity >= this.similarityThreshold) {
        bestSimilarity = similarity;
        bestMatch = entry;
      }
    }

    if (bestMatch) {
      bestMatch.hitCount++;
      console.log(
        `Cache hit! Similarity: ${bestSimilarity.toFixed(3)}, Hit count: ${bestMatch.hitCount}`
      );
    }

    return bestMatch;
  }

  /**
   * Store a new query-response pair
   */
  set(query: string, queryEmbedding: number[], response: any): void {
    // Check if we already have this exact query (by high similarity)
    const existing = this.get(queryEmbedding);
    if (existing && cosineSim(queryEmbedding, existing.queryEmbedding) > 0.99) {
      // Update existing entry
      existing.response = response;
      existing.timestamp = Date.now();
      return;
    }

    // Add new entry
    const entry: CacheEntry = {
      query,
      queryEmbedding,
      response,
      timestamp: Date.now(),
      hitCount: 0,
    };

    this.cache.push(entry);

    // Evict oldest if cache is full
    if (this.cache.length > this.maxSize) {
      // Sort by timestamp and remove oldest
      this.cache.sort((a, b) => b.timestamp - a.timestamp);
      this.cache = this.cache.slice(0, this.maxSize);
    }
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache = [];
  }

  /**
   * Get cache statistics
   */
  getStats(): {
    size: number;
    totalHits: number;
    avgHits: number;
    oldestEntry: number;
  } {
    const totalHits = this.cache.reduce((sum, entry) => sum + entry.hitCount, 0);
    const oldestTimestamp = Math.min(...this.cache.map((e) => e.timestamp));

    return {
      size: this.cache.length,
      totalHits,
      avgHits: this.cache.length > 0 ? totalHits / this.cache.length : 0,
      oldestEntry: oldestTimestamp,
    };
  }
}
