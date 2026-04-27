import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

export async function POST(req: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    const { question, reference, answer, context } = await req.json();
    if (!question || !reference || !answer) {
      return NextResponse.json({ error: "Provide 'question', 'reference', and 'answer'" }, { status: 400 });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: "system",
        content:
          "You grade answers for RAG. Return a JSON object {score:number,reason:string}. The score is 0..1 based on factual agreement with the reference answer; give partial credit for correct subsets, penalize fabrications. Focus on correctness/coverage; ignore style.",
      },
      {
        role: "user",
        content: `Question: ${question}\nReference answer: ${reference}\nModel answer: ${answer}\nRetrieved context (optional):\n${context || ""}`,
      },
    ];

    const completion = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      temperature: 0,
      response_format: { type: "json_object" },
      max_tokens: 200,
    });
    const raw = completion.choices[0]?.message?.content || "{}";
    let grade: any;
    try {
      grade = JSON.parse(raw);
    } catch {
      grade = { score: 0, reason: "Parse error" };
    }
    const score = Math.max(0, Math.min(1, Number(grade.score) || 0));
    const reason = String(grade.reason || "");
    return NextResponse.json({ score, reason });
  } catch (err: any) {
    return openAIErrorResponse(err, "Failed to grade");
  }
}
