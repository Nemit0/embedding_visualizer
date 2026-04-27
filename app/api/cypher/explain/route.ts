import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { query, cypherQuery, results, model = "gpt-4o-mini" } = await req.json();
    if (!query || !cypherQuery) {
      return NextResponse.json({ error: "Provide 'query' and 'cypherQuery'" }, { status: 400 });
    }
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages = [
      {
        role: "system" as const,
        content: "Convert graph query results into a natural language answer.",
      },
      {
        role: "user" as const,
        content: `Question: ${query}\n\nCypher Query: ${cypherQuery}\n\nResults:\n${JSON.stringify(results, null, 2)}\n\nExplain the results:`,
      },
    ];
    const completion = await client.chat.completions.create({ model, messages, temperature: 0.3 });
    const explanation = completion.choices[0]?.message?.content || "";
    return NextResponse.json({ explanation });
  } catch (err: any) {
    return openAIErrorResponse(err, "Explain failed");
  }
}

