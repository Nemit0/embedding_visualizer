/**
 * Natural Language to Cypher Query Generation
 * Converts user questions into Neo4j Cypher queries for graph databases
 */

export interface CypherQuery {
  cypher: string;
  parameters?: Record<string, any>;
  explanation: string;
}

/**
 * Generate Cypher query from natural language using LLM
 */
export async function generateCypherQuery(
  question: string,
  graphSchema: string,
  apiKey: string,
  model: string = "gpt-4o-mini"
): Promise<CypherQuery> {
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
          content: `You are a Neo4j Cypher query expert. Convert natural language questions into valid Cypher queries.

Graph Schema:
${graphSchema}

Guidelines:
- Use MATCH to find patterns
- Use WHERE for filtering
- Use RETURN to specify what to output
- Use relationship types and labels from the schema
- Keep queries simple and efficient
- Use LIMIT to avoid returning too many results

Respond in JSON format:
{
  "cypher": "the Cypher query",
  "explanation": "brief explanation of what the query does"
}`,
        },
        {
          role: "user",
          content: question,
        },
      ],
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    throw new Error(`Cypher generation failed: ${response.statusText}`);
  }

  const data = await response.json();
  const result = JSON.parse(data.choices[0]?.message?.content || "{}");

  return {
    cypher: result.cypher || "",
    explanation: result.explanation || "",
  };
}

/**
 * Example schema description generator
 */
export function describeGraphSchema(
  nodeTypes: string[],
  relationshipTypes: string[]
): string {
  return `Node Labels: ${nodeTypes.join(", ")}
Relationship Types: ${relationshipTypes.join(", ")}

Example patterns:
- (p:Person)-[:WORKS_FOR]->(o:Organization)
- (p:Person)-[:FOUNDED]->(o:Organization)
- (p:Person)-[:COLLABORATED_WITH]->(p2:Person)
- (o:Organization)-[:LOCATED_IN]->(l:Location)`;
}

/**
 * Common Cypher query patterns
 */
export const CYPHER_PATTERNS = {
  // Find entities by name
  FIND_BY_NAME: (label: string, name: string) =>
    `MATCH (n:${label} {name: "${name}"}) RETURN n`,

  // Find relationships
  FIND_RELATIONSHIPS: (entityName: string, relType?: string) => {
    const rel = relType ? `[r:${relType}]` : "[r]";
    return `MATCH (n {name: "${entityName}"})${rel}(m) RETURN n, r, m`;
  },

  // Two-hop path
  TWO_HOP: (start: string, end: string) =>
    `MATCH p=(a {name: "${start}"})-[*..2]-(b {name: "${end}"}) RETURN p`,

  // Find common connections
  COMMON_CONNECTIONS: (entity1: string, entity2: string) =>
    `MATCH (a {name: "${entity1}"})-[r1]-(m)-[r2]-(b {name: "${entity2}"}) RETURN a, r1, m, r2, b`,

  // Get entity with all connections
  GET_SUBGRAPH: (entityName: string, depth: number = 1) =>
    `MATCH (n {name: "${entityName}"})-[r*..${depth}]-(m) RETURN n, r, m`,

  // Count relationships
  COUNT_RELATIONSHIPS: (label: string, relType: string) =>
    `MATCH (n:${label})-[r:${relType}]->() RETURN n.name, count(r) as count ORDER BY count DESC`,
};

/**
 * Validate and sanitize Cypher query
 */
export function sanitizeCypherQuery(query: string): string {
  // Remove potentially dangerous operations
  const dangerous = [
    "DELETE",
    "REMOVE",
    "SET",
    "CREATE",
    "MERGE",
    "DROP",
    "DETACH",
  ];

  const upperQuery = query.toUpperCase();
  for (const keyword of dangerous) {
    if (upperQuery.includes(keyword)) {
      throw new Error(
        `Potentially destructive Cypher operation detected: ${keyword}`
      );
    }
  }

  return query.trim();
}

/**
 * Execute Cypher query against graph (mock implementation - needs actual Neo4j connection)
 */
export async function executeCypherQuery(
  cypher: string,
  graphData: { nodes: any[]; links: any[] }
): Promise<any[]> {
  // This is a simplified in-memory implementation
  // In production, use Neo4j driver to execute queries

  // For now, just return mock results based on simple patterns
  console.log("Executing Cypher:", cypher);

  // Simple MATCH pattern parser (very basic)
  if (cypher.includes("MATCH") && cypher.includes("RETURN")) {
    // Return a subset of nodes/links as example
    return graphData.nodes.slice(0, 5);
  }

  return [];
}

/**
 * Convert Cypher results to natural language
 */
export async function explainCypherResults(
  query: string,
  cypherQuery: string,
  results: any[],
  apiKey: string
): Promise<string> {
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
            "Convert graph query results into a natural language answer to the user's question.",
        },
        {
          role: "user",
          content: `Question: ${query}\n\nCypher Query: ${cypherQuery}\n\nResults:\n${JSON.stringify(results, null, 2)}\n\nExplain the results:`,
        },
      ],
      temperature: 0.3,
    }),
  });

  const data = await response.json();
  return data.choices[0]?.message?.content || "No explanation available.";
}
