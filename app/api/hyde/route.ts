import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { query, model = "gpt-4o-mini" } = await req.json();
    if (!query || typeof query !== "string") {
      return NextResponse.json({ error: "Provide 'query'" }, { status: 400 });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await client.chat.completions.create({
      model,
      messages: [
        {
          role: "system",
          content:
            "Generate a concise, factual paragraph that would answer the user's question. Focus on the type of content that would appear in a document containing the answer. Do not acknowledge uncertainty - just write as if you know the answer.",
        },
        { role: "user", content: query },
      ],
      temperature: 0.3,
      max_tokens: 200,
    });

    const text = completion.choices[0]?.message?.content || "";
    return NextResponse.json({ text, model });
  } catch (err: any) {
    return openAIErrorResponse(err, "HyDE failed");
  }
}

