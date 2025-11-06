/**
 * Enhanced prompting strategies with citations and provenance
 */

export interface PromptConfig {
  requireCitations: boolean;
  maxContextLength?: number;
  temperature?: number;
  allowUncertainty?: boolean;
}

/**
 * Build a RAG prompt with citation requirements
 */
export function buildCitedRAGPrompt(
  query: string,
  contexts: string[],
  config: PromptConfig = { requireCitations: true }
): string {
  const numberedContexts = contexts
    .map((ctx, i) => `[${i + 1}] ${ctx}`)
    .join("\n\n");

  const citationInstruction = config.requireCitations
    ? `

IMPORTANT: For each factual claim in your answer, cite the source using [number] notation. For example: "The company was founded in 2010 [1]."

If the context does not contain sufficient information to answer the question, explicitly state: "Based on the provided context, I cannot fully answer this question because..."`
    : "";

  const uncertaintyInstruction = config.allowUncertainty
    ? "\nIf you're uncertain about any part of the answer, acknowledge it."
    : "";

  return `You are a helpful assistant that answers questions based STRICTLY on the provided context. Do not use external knowledge.

Context:
${numberedContexts}

${citationInstruction}${uncertaintyInstruction}

Question: ${query}

Answer:`;
}

/**
 * Build a self-reflective prompt that validates its own answer
 */
export function buildSelfReflectivePrompt(
  query: string,
  contexts: string[],
  initialAnswer: string
): string {
  const numberedContexts = contexts
    .map((ctx, i) => `[${i + 1}] ${ctx}`)
    .join("\n\n");

  return `You previously answered a question. Now review your answer for accuracy and completeness.

Context:
${numberedContexts}

Question: ${query}

Your previous answer:
${initialAnswer}

Review your answer:
1. Is every claim supported by the context?
2. Are there any contradictions?
3. Did you miss any important information from the context?
4. Are your citations correct?

Provide a REVISED answer if needed, or confirm the original answer is correct. Use [number] citations.

Revised answer:`;
}

/**
 * Build a Chain-of-Thought prompt for complex reasoning
 */
export function buildCoTPrompt(query: string, contexts: string[]): string {
  const numberedContexts = contexts
    .map((ctx, i) => `[${i + 1}] ${ctx}`)
    .join("\n\n");

  return `Answer the question using step-by-step reasoning based on the provided context.

Context:
${numberedContexts}

Question: ${query}

Let's approach this systematically:
1. First, identify the key information needed to answer the question
2. Find relevant facts in the context
3. Reason through how these facts relate to the question
4. Formulate a complete answer with citations [number]

Step-by-step reasoning:`;
}

/**
 * Build a prompt for multi-document synthesis
 */
export function buildSynthesisPrompt(
  query: string,
  documentGroups: { source: string; content: string }[]
): string {
  const groupedContext = documentGroups
    .map(
      (group, i) =>
        `Source: ${group.source}\n[${i + 1}] ${group.content}`
    )
    .join("\n\n");

  return `Synthesize information from multiple sources to answer the question. If sources conflict, note the discrepancy.

${groupedContext}

Question: ${query}

Synthesized answer (cite sources with [number]):`;
}

/**
 * Build a prompt for knowledge graph question answering
 */
export function buildGraphQAPrompt(
  query: string,
  graphFacts: string[],
  includeReasoning: boolean = true
): string {
  const facts = graphFacts.map((f, i) => `${i + 1}. ${f}`).join("\n");

  const reasoningInstruction = includeReasoning
    ? "\n\nExplain your reasoning using the graph relationships."
    : "";

  return `Answer the question using the knowledge graph facts below. Each fact is a relationship triple.

Knowledge Graph Facts:
${facts}

Question: ${query}${reasoningInstruction}

Answer:`;
}

/**
 * Prompt templates for specific tasks
 */
export const PROMPT_TEMPLATES = {
  FACT_EXTRACTION: `Extract factual statements from the following text. Format as a JSON array of strings.

Text:
{text}

Facts (JSON array):`,

  ENTITY_EXTRACTION: `Extract all named entities from the text and categorize them.

Text:
{text}

Respond in JSON:
{
  "people": ["name1", "name2", ...],
  "organizations": ["org1", "org2", ...],
  "locations": ["loc1", "loc2", ...],
  "other": ["entity1", ...]
}`,

  QUERY_CLARIFICATION: `The user asked: "{query}"

This question is ambiguous or could be interpreted multiple ways. Generate 2-3 clarifying questions to better understand what the user wants.

Clarifying questions:`,

  SUMMARIZATION_WITH_CITATIONS: `Summarize the following context in 2-3 sentences, citing key facts with [number] notation.

Context:
{context}

Summary:`,
};

/**
 * Fill in template placeholders
 */
export function fillTemplate(
  template: string,
  values: Record<string, string>
): string {
  let result = template;
  for (const [key, value] of Object.entries(values)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, "g"), value);
  }
  return result;
}
