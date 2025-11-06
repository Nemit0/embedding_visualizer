export type Chunk = {
  id: string;
  text: string;
  sourceId: number;
  start: number;
  end: number;
};

export function simpleParagraphChunk(
  docs: string[]
): Chunk[] {
  const chunks: Chunk[] = [];
  docs.forEach((doc, di) => {
    const parts = doc
      .split(/\n\s*\n/g)
      .map((p) => p.trim())
      .filter(Boolean);
    let offset = 0;
    for (const p of parts) {
      const start = doc.indexOf(p, offset);
      const end = start + p.length;
      offset = end;
      chunks.push({ id: `${di}-${start}-${end}`, text: p, sourceId: di, start, end });
    }
  });
  return chunks;
}

export function slidingWindowChunk(
  docs: string[],
  opts: { size: number; overlap: number }
): Chunk[] {
  const chunks: Chunk[] = [];
  const size = Math.max(32, opts.size);
  const overlap = Math.min(Math.floor(size / 2), Math.max(0, opts.overlap));
  docs.forEach((doc, di) => {
    const tokens = doc.split(/(\s+)/g);
    let i = 0;
    while (i < tokens.length) {
      const windowTokens = tokens.slice(i, i + size);
      const text = windowTokens.join("").trim();
      const startChar = tokens.slice(0, i).join("").length;
      const endChar = startChar + text.length;
      if (text) {
        chunks.push({ id: `${di}-${startChar}-${endChar}`, text, sourceId: di, start: startChar, end: endChar });
      }
      if (i + size >= tokens.length) break;
      i += size - overlap;
    }
  });
  return chunks;
}

export function estimateTokensFromChars(text: string): number {
  const norm = text.replace(/\s+/g, " ");
  return Math.ceil(norm.length / 4);
}

export function suggestWindowParams(
  docs: string[],
  targetTokens = 200,
  overlapTokens = 64
) {
  const size = Math.max(32, Math.round(targetTokens * 4));
  const overlap = Math.max(0, Math.round(overlapTokens * 4));
  return { size, overlap };
}

