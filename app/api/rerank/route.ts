import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

/**
 * LLM-based re-ranking API
 * Input: { query: string, documents: string[], indices?: number[], model?: string }
 * Output: { reranked: { index: number; score: number }[] }
 */
export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }

    const body = await req.json();
    const query: string = body?.query ?? "";
    const documents: string[] = Array.isArray(body?.documents) ? body.documents : [];
    const indices: number[] | null = Array.isArray(body?.indices) ? body.indices : null;
    const model: string = body?.model ?? "gpt-4o-mini";

    if (!query || documents.length === 0) {
      return NextResponse.json(
        { error: "Provide 'query' and non-empty 'documents'" },
        { status: 400 }
      );
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const targetIdxs = indices ?? documents.map((_, i) => i);

    const results: { index: number; score: number }[] = [];
    for (const idx of targetIdxs) {
      const doc = documents[idx] ?? "";
      const completion = await client.chat.completions.create({
        model,
        messages: [
          {
            role: "system",
            content:
              "Rate how relevant the document is to answering the query. Respond with only a number from 0 (not relevant) to 10 (highly relevant).",
          },
          {
            role: "user",
            content: `Query: ${query}\n\nDocument: ${doc.substring(0, 800)}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 10,
      });

      const scoreText = completion.choices[0]?.message?.content || "0";
      const score = Math.max(0, Math.min(10, parseFloat(scoreText)));
      results.push({ index: idx, score: isNaN(score) ? 0 : score / 10 });
    }

    results.sort((a, b) => b.score - a.score);
    return NextResponse.json({ reranked: results });
  } catch (err: any) {
    return openAIErrorResponse(err, "Rerank failed");
  }
}

