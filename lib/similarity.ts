export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function norm(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

export function cosineSim(a: number[], b: number[]): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return dot(a, b) / (na * nb);
}

export function topKSimilar(
  query: number[],
  docs: number[][],
  k: number
): { index: number; score: number }[] {
  const scores = docs.map((v, i) => ({ index: i, score: cosineSim(query, v) }));
  scores.sort((a, b) => b.score - a.score);
  return scores.slice(0, Math.min(k, scores.length));
}

export function mmr(
  query: number[],
  docs: number[][],
  k: number,
  lambda = 0.5
): { index: number; score: number }[] {
  const n = docs.length;
  const selected: number[] = [];
  const candidates = Array.from({ length: n }, (_, i) => i);
  const simQuery = docs.map((d) => cosineSim(query, d));

  while (selected.length < k && candidates.length > 0) {
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (const i of candidates) {
      let diversity = 0;
      for (const j of selected) {
        const sim = cosineSim(docs[i], docs[j]);
        if (sim > diversity) diversity = sim;
      }
      const score = lambda * simQuery[i] - (1 - lambda) * diversity;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    selected.push(bestIdx);
    const pos = candidates.indexOf(bestIdx);
    if (pos >= 0) candidates.splice(pos, 1);
  }
  return selected.map((i) => ({ index: i, score: simQuery[i] }));
}

