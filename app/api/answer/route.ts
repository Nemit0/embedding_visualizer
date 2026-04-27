import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { buildCitedRAGPrompt } from "@/lib/prompts";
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
    const query: string = body?.query ?? "";
    const context: string = body?.context ?? "";
    const model: string = body?.model ?? "gpt-4o-mini";
    const requireCitations: boolean = !!body?.requireCitations;
    const allowUncertainty: boolean = !!body?.allowUncertainty;

    if (!query) {
      return NextResponse.json(
        { error: "Provide a non-empty 'query'" },
        { status: 400 }
      );
    }

    let messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];

    if (requireCitations) {
      const prompt = buildCitedRAGPrompt(query, context.split("\n\n").filter(Boolean), {
        requireCitations: true,
        allowUncertainty,
        temperature: 0.2,
      });
      messages = [
        { role: "system", content: "Follow the user's instructions carefully." },
        { role: "user", content: prompt },
      ];
    } else {
      messages = [
        {
          role: "system",
          content:
            "You are a helpful assistant that answers strictly using the provided context when relevant. If the context is insufficient, say so briefly before answering concisely.",
        },
        { role: "user", content: `Context:\n${context}\n\nQuestion: ${query}` },
      ];
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await client.chat.completions.create({
      model,
      messages,
      temperature: 0.2,
    });

    const answer = completion.choices[0]?.message?.content ?? "";
    return NextResponse.json({ answer, model });
  } catch (err: any) {
    return openAIErrorResponse(err, "Failed to get answer");
  }
}
