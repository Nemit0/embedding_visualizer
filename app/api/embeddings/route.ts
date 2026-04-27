import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: "Missing OPENAI_API_KEY on server" },
        { status: 500 }
      );
    }

    const body = await req.json();
    const texts: string[] = body?.texts ?? [];
    const model: string = body?.model ?? "text-embedding-3-small";

    if (!Array.isArray(texts) || texts.length === 0) {
      return NextResponse.json(
        { error: "Provide a non-empty 'texts' array" },
        { status: 400 }
      );
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const resp = await client.embeddings.create({
      model,
      input: texts,
    });

    const vectors = resp.data.map((d) => d.embedding);
    return NextResponse.json({ embeddings: vectors, model });
  } catch (err: any) {
    return openAIErrorResponse(err, "Failed to create embeddings");
  }
}
