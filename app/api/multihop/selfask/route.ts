import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

function cosineSim(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i]*a[i]; nb += b[i]*b[i]; }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { query, maxHops = 3, chunks, embeddings, topK = 5, model = "gpt-4o-mini", embedModel = "text-embedding-3-small" } = await req.json();
    if (!query || !Array.isArray(chunks) || !Array.isArray(embeddings) || chunks.length !== embeddings.length) {
      return NextResponse.json({ error: "Provide 'query', 'chunks': string[], and matching 'embeddings': number[][]" }, { status: 400 });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    async function retrieveFor(question: string): Promise<string[]> {
      const emb = await client.embeddings.create({ model: embedModel, input: [question] });
      const qv = emb.data[0]?.embedding as number[];
      const scored = (embeddings as number[][]).map((v: number[], i: number) => ({ i, s: cosineSim(qv, v) }));
      scored.sort((a, b) => b.s - a.s);
      const top = scored.slice(0, Math.min(topK, scored.length)).map((x) => x.i);
      return top.map((i) => (chunks as string[])[i] ?? "");
    }

    type Step = { question: string; retrieved: string[]; answer: string };
    const steps: Step[] = [];
    let currentQuery: string = query;

    for (let hop = 0; hop < Math.max(1, Math.min(5, maxHops)); hop++) {
      const prev = steps.map((s, i) => `Step ${i + 1}: ${s.question}\nContext: ${s.retrieved.join(" ")}\nInterim: ${s.answer}`).join("\n\n");
      const decide = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: `You are helping answer a complex question using a step-by-step approach.

If you need more information to answer, output a follow-up question in this format:
Follow-up: <your question>

If you have enough information to answer, output:
Answer: <your final answer>

Previous steps:
${prev}` },
          { role: "user", content: `Original question: ${query}\n\nCurrent focus: ${currentQuery}` },
        ],
        temperature: 0.3,
        max_tokens: 300,
      });
      const out = decide.choices[0]?.message?.content || "";
      if (out.includes("Answer:")) {
        const finalAnswer = out.split("Answer:")[1].trim();
        return NextResponse.json({ steps, finalAnswer, totalRetrievals: steps.length });
      } else if (out.includes("Follow-up:")) {
        const follow = out.split("Follow-up:")[1].trim();
        const retrieved = await retrieveFor(follow);
        const ans = await client.chat.completions.create({
          model,
          messages: [
            { role: "system", content: "Answer the question using the provided context. Be concise. If the context doesn't contain the answer, say so." },
            { role: "user", content: `Context:\n${retrieved.join("\n\n")}\n\nQuestion: ${follow}` },
          ],
          temperature: 0.2,
          max_tokens: 150,
        });
        const interim = ans.choices[0]?.message?.content || "No answer found.";
        steps.push({ question: follow, retrieved, answer: interim });
        currentQuery = follow;
      } else {
        // fallback: try to answer with original query
        const retrieved = await retrieveFor(query);
        const final = await client.chat.completions.create({
          model,
          messages: [
            { role: "system", content: "Answer the question using the provided context." },
            { role: "user", content: `Context:\n${retrieved.join("\n\n")}\n\nQuestion: ${query}` },
          ],
          temperature: 0.2,
        });
        const finalAnswer = final.choices[0]?.message?.content || "Unable to answer.";
        return NextResponse.json({ steps, finalAnswer, totalRetrievals: steps.length });
      }
    }

    const finalAnswer =
      "Max reasoning steps reached. Answer based on collected information: " +
      steps.map((s) => s.answer).join(" ");
    return NextResponse.json({ steps, finalAnswer, totalRetrievals: steps.length });
  } catch (err: any) {
    return openAIErrorResponse(err, "Self-Ask failed");
  }
}

