/**
 * Multi-hop Reasoning and Self-Ask Pattern
 * Implements iterative retrieval for complex queries
 */

export interface RetrievalStep {
  question: string;
  retrieved: string[];
  answer: string;
}

export interface MultiHopResult {
  steps: RetrievalStep[];
  finalAnswer: string;
  totalRetrievals: number;
}

/**
 * Self-Ask with search pattern
 * LLM breaks down complex question into sub-questions and searches for each
 */
export async function selfAskWithSearch(
  query: string,
  retrievalFn: (question: string) => Promise<string[]>,
  apiKey: string,
  maxHops: number = 3,
  model: string = "gpt-4o-mini"
): Promise<MultiHopResult> {
  const steps: RetrievalStep[] = [];
  let currentQuery = query;

  for (let hop = 0; hop < maxHops; hop++) {
    // Ask LLM if it needs to retrieve more information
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
            content: `You are helping answer a complex question using a step-by-step approach.

If you need more information to answer, output a follow-up question in this format:
Follow-up: <your question>

If you have enough information to answer, output:
Answer: <your final answer>

Previous steps:
${steps.map((s, i) => `Step ${i + 1}: ${s.question}\nContext: ${s.retrieved.join(" ")}\nInterim: ${s.answer}`).join("\n\n")}`,
          },
          {
            role: "user",
            content: `Original question: ${query}\n\nCurrent focus: ${currentQuery}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 300,
      }),
    });

    if (!response.ok) {
      throw new Error("Self-ask failed");
    }

    const data = await response.json();
    const llmOutput = data.choices[0]?.message?.content || "";

    // Check if LLM wants to ask a follow-up or provide final answer
    if (llmOutput.includes("Answer:")) {
      const finalAnswer = llmOutput.split("Answer:")[1].trim();
      return {
        steps,
        finalAnswer,
        totalRetrievals: steps.length,
      };
    } else if (llmOutput.includes("Follow-up:")) {
      const followUp = llmOutput.split("Follow-up:")[1].trim();

      // Retrieve context for follow-up question
      const retrieved = await retrievalFn(followUp);

      // Get interim answer using retrieved context
      const answerResp = await fetch("https://api.openai.com/v1/chat/completions", {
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
                "Answer the question using the provided context. Be concise. If the context doesn't contain the answer, say so.",
            },
            {
              role: "user",
              content: `Context:\n${retrieved.join("\n\n")}\n\nQuestion: ${followUp}`,
            },
          ],
          temperature: 0.2,
          max_tokens: 150,
        }),
      });

      const answerData = await answerResp.json();
      const interimAnswer = answerData.choices[0]?.message?.content || "No answer found.";

      steps.push({
        question: followUp,
        retrieved,
        answer: interimAnswer,
      });

      currentQuery = followUp;
    } else {
      // LLM didn't follow format, try to answer with what we have
      const retrieved = await retrievalFn(query);
      const finalResp = await fetch("https://api.openai.com/v1/chat/completions", {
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
              content: "Answer the question using the provided context.",
            },
            {
              role: "user",
              content: `Context:\n${retrieved.join("\n\n")}\n\nQuestion: ${query}`,
            },
          ],
          temperature: 0.2,
        }),
      });

      const finalData = await finalResp.json();
      return {
        steps,
        finalAnswer: finalData.choices[0]?.message?.content || "Unable to answer.",
        totalRetrievals: steps.length,
      };
    }
  }

  // Max hops reached, provide best answer with what we have
  return {
    steps,
    finalAnswer:
      "Max reasoning steps reached. Answer based on collected information: " +
      steps.map((s) => s.answer).join(" "),
    totalRetrievals: steps.length,
  };
}

/**
 * Simpler multi-hop: decompose query into sub-queries upfront
 */
export async function decomposeAndRetrieve(
  query: string,
  retrievalFn: (question: string) => Promise<string[]>,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<MultiHopResult> {
  // First, decompose the query
  const decomposeResp = await fetch("https://api.openai.com/v1/chat/completions", {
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
          content: `Break down complex questions into simpler sub-questions that can be answered independently.

Output format (JSON array of strings):
["sub-question 1", "sub-question 2", ...]

If the question is already simple, return just one question.`,
        },
        {
          role: "user",
          content: query,
        },
      ],
      temperature: 0.3,
      response_format: { type: "json_object" },
    }),
  });

  const decomposeData = await decomposeResp.json();
  let subQuestions: string[] = [];
  try {
    const parsed = JSON.parse(decomposeData.choices[0]?.message?.content || "{}");
    subQuestions = parsed.questions || [query];
  } catch {
    subQuestions = [query];
  }

  // Retrieve for each sub-question
  const steps: RetrievalStep[] = [];
  for (const sq of subQuestions) {
    const retrieved = await retrievalFn(sq);

    // Get answer for sub-question
    const answerResp = await fetch("https://api.openai.com/v1/chat/completions", {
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
            content: "Answer the question concisely using the provided context.",
          },
          {
            role: "user",
            content: `Context:\n${retrieved.join("\n\n")}\n\nQuestion: ${sq}`,
          },
        ],
        temperature: 0.2,
        max_tokens: 200,
      }),
    });

    const answerData = await answerResp.json();
    steps.push({
      question: sq,
      retrieved,
      answer: answerData.choices[0]?.message?.content || "No answer.",
    });
  }

  // Synthesize final answer from all sub-answers
  const synthesisResp = await fetch("https://api.openai.com/v1/chat/completions", {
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
            "Synthesize a final answer to the original question using the sub-answers below.",
        },
        {
          role: "user",
          content: `Original question: ${query}\n\nSub-answers:\n${steps.map((s) => `- ${s.question}: ${s.answer}`).join("\n")}`,
        },
      ],
      temperature: 0.2,
      max_tokens: 300,
    }),
  });

  const synthesisData = await synthesisResp.json();

  return {
    steps,
    finalAnswer: synthesisData.choices[0]?.message?.content || "Unable to synthesize answer.",
    totalRetrievals: steps.length,
  };
}
