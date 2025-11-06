/**
 * HyDE (Hypothetical Document Embeddings)
 * Generates a hypothetical answer document for better semantic retrieval
 */

export async function generateHypotheticalDocument(
  query: string,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "Generate a concise, factual paragraph that would answer the user's question. Focus on the type of content that would appear in a document containing the answer. Do not acknowledge uncertainty - just write as if you know the answer.",
        },
        {
          role: "user",
          content: query,
        },
      ],
      temperature: 0.3,
      max_tokens: 200,
    }),
  });

  if (!response.ok) {
    throw new Error(`HyDE generation failed: ${response.statusText}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content || "";
}
