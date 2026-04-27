import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const body = await req.json();
    const texts: string[] = Array.isArray(body?.texts) ? body.texts : [];
    if (texts.length === 0) {
      return NextResponse.json({ error: "Provide 'texts': string[]" }, { status: 400 });
    }
    const model: string = body?.model ?? "gpt-4o-mini";

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    // Process each text sequentially to stay within token limits
    const results: any[] = [];
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        {
          role: "system",
          content:
            "Extract a clean knowledge graph as triples from the user's text. Return strict JSON: {\"triples\":[{\"subject\":string,\"relation\":string,\"object\":string,\"confidence\":number}]} . Keep entities short; prefer canonical names; omit trivial relations; confidence 0..1.",
        },
        {
          role: "user",
          content: `Text:\n${t}`,
        },
      ];
      const completion = await client.chat.completions.create({
        model,
        messages,
        temperature: 0.1,
        response_format: { type: "json_object" },
        max_tokens: 800,
      });
      const raw = completion.choices[0]?.message?.content || "{}";
      let parsed: any = {};
      try {
        parsed = JSON.parse(raw);
      } catch {}
      const triples = Array.isArray(parsed.triples)
        ? parsed.triples
            .map((tr: any) => ({
              subject: String(tr.subject || "").trim(),
              relation: String(tr.relation || "").trim(),
              object: String(tr.object || "").trim(),
              confidence: Math.max(0, Math.min(1, Number(tr.confidence ?? 0.8))),
              index: i,
            }))
            .filter((tr: any) => tr.subject && tr.relation && tr.object)
        : [];
      results.push(triples);
    }
    return NextResponse.json({ triplesByText: results });
  } catch (err: any) {
    return openAIErrorResponse(err, "KG extraction failed");
  }
}
