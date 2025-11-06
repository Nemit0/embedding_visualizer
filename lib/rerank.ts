/**
 * Re-ranking utilities for improving retrieval quality
 */

import { cosineSim } from "./similarity";

export interface RerankResult {
  index: number;
  score: number;
  originalScore: number;
}

/**
 * Cross-encoder style re-ranking using LLM to score query-document relevance
 */
export async function rerankWithLLM(
  query: string,
  documents: string[],
  indices: number[],
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<RerankResult[]> {
  const results: RerankResult[] = [];

  for (const idx of indices) {
    const doc = documents[idx];

    // Use LLM to score relevance on a scale of 0-10
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "Rate how relevant the document is to answering the query. Respond with only a number from 0 (not relevant) to 10 (highly relevant).",
          },
          {
            role: "user",
            content: `Query: ${query}\n\nDocument: ${doc.substring(0, 500)}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 10,
      }),
    });

    if (!response.ok) continue;

    const data = await response.json();
    const scoreText = data.choices[0]?.message?.content || "0";
    const score = parseFloat(scoreText) / 10; // normalize to 0-1

    results.push({
      index: idx,
      score: isNaN(score) ? 0 : score,
      originalScore: 0,
    });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Semantic re-ranking using query expansion
 * Generates multiple query variations and uses their embeddings for better matching
 */
export async function rerankWithQueryExpansion(
  queryEmbedding: number[],
  documentEmbeddings: number[][],
  indices: number[],
  queryVariations: number[][] // embeddings of query variations
): Promise<RerankResult[]> {
  const results: RerankResult[] = [];

  for (const idx of indices) {
    const docEmb = documentEmbeddings[idx];

    // Score against original query
    const originalScore = cosineSim(queryEmbedding, docEmb);

    // Score against all variations and take max
    let maxVariationScore = 0;
    for (const varEmb of queryVariations) {
      const varScore = cosineSim(varEmb, docEmb);
      if (varScore > maxVariationScore) {
        maxVariationScore = varScore;
      }
    }

    // Combine original and variation scores
    const finalScore = 0.6 * originalScore + 0.4 * maxVariationScore;

    results.push({
      index: idx,
      score: finalScore,
      originalScore,
    });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Simple reciprocal rank fusion for combining multiple ranking lists
 */
export function reciprocalRankFusion(
  rankings: { index: number; score: number }[][],
  k: number = 60
): { index: number; score: number }[] {
  const scoreMap = new Map<number, number>();

  for (const ranking of rankings) {
    ranking.forEach((item, rank) => {
      const rrfScore = 1 / (k + rank + 1);
      scoreMap.set(item.index, (scoreMap.get(item.index) || 0) + rrfScore);
    });
  }

  const results = Array.from(scoreMap.entries()).map(([index, score]) => ({
    index,
    score,
  }));

  results.sort((a, b) => b.score - a.score);
  return results;
}
