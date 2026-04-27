import { NextRequest } from "next/server";
import OpenAI from "openai";
import { openAIErrorPlainResponse } from "@/lib/openaiError";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!process.env.OPENAI_API_KEY) {
    return new Response("Missing OPENAI_API_KEY", { status: 500 });
  }
  try {
    const body = await req.json();
    const query: string = body?.query ?? "";
    const context: string = body?.context ?? "";
    const model: string = body?.model ?? "gpt-4o-mini";
    if (!query) return new Response("Missing query", { status: 400 });

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: "system",
        content:
          "You are a helpful assistant that answers strictly using the provided context when relevant. If the context is insufficient, say so briefly before answering concisely.",
      },
      { role: "user", content: `Context:\n${context}\n\nQuestion: ${query}` },
    ];

    const stream = await client.chat.completions.create({
      model,
      messages,
      temperature: 0.2,
      stream: true,
    });

    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const delta = chunk.choices?.[0]?.delta?.content || "";
            if (delta) controller.enqueue(encoder.encode(delta));
          }
        } catch (e) {
          controller.error(e);
          return;
        }
        controller.close();
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Transfer-Encoding": "chunked",
      },
    });
  } catch (e: any) {
    return openAIErrorPlainResponse(e, "Stream failed");
  }
}
