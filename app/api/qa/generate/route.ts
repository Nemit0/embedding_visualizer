import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { docs, n = 5 } = await req.json();
    if (!docs || typeof docs !== "string") {
      return NextResponse.json({ error: "Provide 'docs' string" }, { status: 400 });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: "system",
        content:
          "You create evaluation Q&A pairs for RAG. Questions must be answerable concisely from the given document text. Avoid opinions. Use concrete facts. Output strict JSON {\\\"qas\\\":[{\\\"question\\\":...,\\\"answer\\\":...}]}.",
      },
      {
        role: "user",
        content: `Create ${n} Q&A pairs based only on this text.\n\nTEXT:\n${docs}`,
      },
    ];

    const completion = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      temperature: 0.2,
      response_format: { type: "json_object" },
      max_tokens: 800,
    });

    const raw = completion.choices[0]?.message?.content || "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { qas: [] };
    }
    const qas = Array.isArray(parsed.qas)
      ? parsed.qas
          .map((q: any) => ({ question: String(q.question || "").trim(), answer: String(q.answer || "").trim() }))
          .filter((q: any) => q.question && q.answer)
      : [];

    return NextResponse.json({ qas });
  } catch (err: any) {
    return openAIErrorResponse(err, "Failed to generate QAs");
  }
}
