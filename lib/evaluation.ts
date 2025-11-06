/**
 * RAGAS-inspired evaluation framework
 * Evaluates RAG system quality on multiple dimensions
 */

export interface RAGASMetrics {
  faithfulness: number; // answer supported by context (0-1)
  answerRelevancy: number; // answer addresses the question (0-1)
  contextRelevancy: number; // retrieved context is relevant (0-1)
  contextRecall: number; // all needed info was retrieved (0-1)
  contextPrecision: number; // retrieved context is focused (0-1)
}

export interface EvaluationResult {
  metrics: RAGASMetrics;
  details: {
    faithfulnessReason: string;
    relevancyReason: string;
  };
}

/**
 * Evaluate faithfulness: Is the answer grounded in the retrieved context?
 */
export async function evaluateFaithfulness(
  answer: string,
  context: string,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<{ score: number; reason: string }> {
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
          content: `You are evaluating if an answer is faithful to (supported by) the given context.

Score from 0.0 to 1.0:
- 1.0: Every claim in the answer is directly supported by the context
- 0.5: Some claims are supported, some are not or are inferred
- 0.0: Answer contradicts context or makes unsupported claims

Respond in JSON: {"score": number, "reason": "brief explanation"}`,
        },
        {
          role: "user",
          content: `Context:\n${context}\n\nAnswer:\n${answer}\n\nEvaluate faithfulness:`,
        },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    return { score: 0, reason: "Evaluation failed" };
  }

  const data = await response.json();
  try {
    const result = JSON.parse(data.choices[0]?.message?.content || "{}");
    return {
      score: Math.max(0, Math.min(1, result.score || 0)),
      reason: result.reason || "",
    };
  } catch {
    return { score: 0, reason: "Parse error" };
  }
}

/**
 * Evaluate answer relevancy: Does the answer address the question?
 */
export async function evaluateAnswerRelevancy(
  question: string,
  answer: string,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<{ score: number; reason: string }> {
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
          content: `Evaluate if the answer properly addresses the question.

Score from 0.0 to 1.0:
- 1.0: Answer fully and directly addresses the question
- 0.5: Answer partially addresses the question or is tangential
- 0.0: Answer doesn't address the question at all

Respond in JSON: {"score": number, "reason": "brief explanation"}`,
        },
        {
          role: "user",
          content: `Question:\n${question}\n\nAnswer:\n${answer}\n\nEvaluate relevancy:`,
        },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    return { score: 0, reason: "Evaluation failed" };
  }

  const data = await response.json();
  try {
    const result = JSON.parse(data.choices[0]?.message?.content || "{}");
    return {
      score: Math.max(0, Math.min(1, result.score || 0)),
      reason: result.reason || "",
    };
  } catch {
    return { score: 0, reason: "Parse error" };
  }
}

/**
 * Evaluate context relevancy: Is the retrieved context relevant to the question?
 */
export async function evaluateContextRelevancy(
  question: string,
  context: string,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<number> {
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
            "Rate how relevant the context is to answering the question. Respond with only a number from 0.0 (not relevant) to 1.0 (highly relevant).",
        },
        {
          role: "user",
          content: `Question:\n${question}\n\nContext:\n${context}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 10,
    }),
  });

  if (!response.ok) return 0;

  const data = await response.json();
  const scoreText = data.choices[0]?.message?.content || "0";
  const score = parseFloat(scoreText);
  return isNaN(score) ? 0 : Math.max(0, Math.min(1, score));
}

/**
 * Full RAGAS evaluation
 */
export async function evaluateRAG(
  question: string,
  answer: string,
  context: string,
  apiKey: string,
  groundTruth?: string // optional reference answer for recall/precision
): Promise<EvaluationResult> {
  const [faithfulness, relevancy, contextRel] = await Promise.all([
    evaluateFaithfulness(answer, context, apiKey),
    evaluateAnswerRelevancy(question, answer, apiKey),
    evaluateContextRelevancy(question, context, apiKey),
  ]);

  // Context recall and precision require ground truth or are simplified here
  const contextRecall = groundTruth ? await evaluateContextRecall(groundTruth, context, apiKey) : 0.5;
  const contextPrecision = 1 - Math.abs(context.length - 500) / 500; // simple heuristic

  return {
    metrics: {
      faithfulness: faithfulness.score,
      answerRelevancy: relevancy.score,
      contextRelevancy: contextRel,
      contextRecall,
      contextPrecision: Math.max(0, Math.min(1, contextPrecision)),
    },
    details: {
      faithfulnessReason: faithfulness.reason,
      relevancyReason: relevancy.reason,
    },
  };
}

async function evaluateContextRecall(
  groundTruth: string,
  context: string,
  apiKey: string
): Promise<number> {
  // Check if ground truth information is present in context
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Rate what fraction of the ground truth information is covered by the context. Respond with only a number from 0.0 (none covered) to 1.0 (fully covered).",
        },
        {
          role: "user",
          content: `Ground truth:\n${groundTruth}\n\nContext:\n${context}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 10,
    }),
  });

  if (!response.ok) return 0;

  const data = await response.json();
  const score = parseFloat(data.choices[0]?.message?.content || "0");
  return isNaN(score) ? 0 : Math.max(0, Math.min(1, score));
}
