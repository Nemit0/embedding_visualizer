import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { openAIErrorResponse } from "@/lib/openaiError";

/**
 * Enhanced KG extraction with:
 * - Entity typing (Person, Organization, Location, etc.)
 * - Source provenance tracking
 * - Relation normalization hints
 */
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
    const useEntityTypes: boolean = body?.useEntityTypes ?? true;
    const trackProvenance: boolean = body?.trackProvenance ?? true;

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    // Enhanced system prompt with entity typing
    const systemPrompt = useEntityTypes
      ? `Extract a knowledge graph from the text with typed entities and relations.

Return strict JSON format:
{
  "entities": [
    {"name": string, "type": "Person"|"Organization"|"Location"|"Topic"|"Work"|"Other", "mentions": [string]}
  ],
  "triples": [
    {"subject": string, "subjectType": string, "relation": string, "object": string, "objectType": string, "confidence": number}
  ]
}

Guidelines:
- Use canonical entity names (e.g., "Google Inc." not "Google")
- Entity types: Person, Organization, Location, Topic, Work, Other
- Relation should be verb phrases (e.g., "founded", "works_for", "located_in")
- Confidence: 0.0 to 1.0 based on clarity in text
- Include all meaningful relationships, avoid trivial ones`
      : `Extract a clean knowledge graph as triples from the user's text. Return strict JSON: {"triples":[{"subject":string,"relation":string,"object":string,"confidence":number}]}. Keep entities short; prefer canonical names; omit trivial relations; confidence 0..1.`;

    // Process each text sequentially
    const results: any[] = [];
    const allEntities = new Map<string, any>(); // entity name -> entity object

    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        {
          role: "system",
          content: systemPrompt,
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
        max_tokens: 1000,
      });

      const raw = completion.choices[0]?.message?.content || "{}";
      let parsed: any = {};
      try {
        parsed = JSON.parse(raw);
      } catch {}

      // Process entities
      if (useEntityTypes && Array.isArray(parsed.entities)) {
        for (const entity of parsed.entities) {
          const name = entity.name?.trim();
          if (!name) continue;

          if (!allEntities.has(name)) {
            allEntities.set(name, {
              name,
              type: entity.type || "Other",
              mentions: entity.mentions || [name],
              sources: [i],
            });
          } else {
            // Merge mentions and sources
            const existing = allEntities.get(name)!;
            if (entity.mentions) {
              existing.mentions = Array.from(
                new Set([...existing.mentions, ...entity.mentions])
              );
            }
            if (!existing.sources.includes(i)) {
              existing.sources.push(i);
            }
          }
        }
      }

      // Process triples with provenance
      const triples = Array.isArray(parsed.triples)
        ? parsed.triples
            .map((tr: any) => {
              const triple: any = {
                subject: String(tr.subject || "").trim(),
                relation: String(tr.relation || "").trim(),
                object: String(tr.object || "").trim(),
                confidence: Math.max(0, Math.min(1, Number(tr.confidence ?? 0.8))),
              };

              if (useEntityTypes) {
                triple.subjectType = tr.subjectType || "Other";
                triple.objectType = tr.objectType || "Other";
              }

              if (trackProvenance) {
                triple.sourceIndex = i;
                triple.sourceText = t.substring(0, 200); // First 200 chars for reference
              }

              return triple;
            })
            .filter((tr: any) => tr.subject && tr.relation && tr.object)
        : [];

      results.push(triples);
    }

    return NextResponse.json({
      triplesByText: results,
      entities: Array.from(allEntities.values()),
      metadata: {
        totalTexts: texts.length,
        totalTriples: results.flat().length,
        totalEntities: allEntities.size,
      },
    });
  } catch (err: any) {
    return openAIErrorResponse(err, "Enhanced KG extraction failed");
  }
}
