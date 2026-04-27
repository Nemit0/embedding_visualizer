import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { question, graphSchema, model = "gpt-4o-mini" } = await req.json();
    if (!question || !graphSchema) {
      return NextResponse.json({ error: "Provide 'question' and 'graphSchema'" }, { status: 400 });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages = [
      {
        role: "system" as const,
        content: `You are a Neo4j Cypher expert. Convert natural language questions into valid Cypher queries using the provided schema.

Graph Schema:\n${graphSchema}

Guidelines:\n- Use MATCH / WHERE / RETURN
- Use relationship types and labels from the schema
- Keep queries efficient and use LIMIT

Respond JSON: {"cypher": string, "explanation": string}`,
      },
      { role: "user" as const, content: question },
    ];
    const completion = await client.chat.completions.create({
      model,
      messages,
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 400,
    });
    const raw = completion.choices[0]?.message?.content || "{}";
    let parsed: any = {};
    try {
      parsed = JSON.parse(raw);
    } catch {}
    return NextResponse.json({ cypher: parsed.cypher || "", explanation: parsed.explanation || "" });
  } catch (err: any) {
    return openAIErrorResponse(err, "Cypher generation failed");
  }
}

