/**
 * Entity Linking and Disambiguation
 * Links entity mentions to canonical IDs and resolves ambiguities
 */

export interface Entity {
  mention: string; // original text mention
  canonicalId: string; // unique identifier
  canonicalName: string; // normalized name
  type?: string; // entity type (Person, Organization, Location, etc.)
  confidence: number;
  aliases: string[]; // known aliases
}

export interface EntityMention {
  text: string;
  start: number;
  end: number;
  type?: string;
}

/**
 * Simple entity normalization and deduplication
 */
export class EntityLinker {
  private entityMap = new Map<string, Entity>();
  private aliasMap = new Map<string, string>(); // alias -> canonical ID

  /**
   * Normalize entity mention to canonical form
   */
  static normalize(text: string): string {
    return text
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/^(the|a|an)\s+/i, ""); // remove articles
  }

  /**
   * Link an entity mention to a canonical ID
   */
  link(mention: string, type?: string): Entity {
    const normalized = EntityLinker.normalize(mention);

    // Check if we've seen this alias before
    if (this.aliasMap.has(normalized)) {
      const canonicalId = this.aliasMap.get(normalized)!;
      const entity = this.entityMap.get(canonicalId)!;
      return entity;
    }

    // Check for fuzzy matches with existing entities
    for (const [id, entity] of this.entityMap.entries()) {
      // Exact match on canonical name
      if (EntityLinker.normalize(entity.canonicalName) === normalized) {
        this.aliasMap.set(normalized, id);
        if (!entity.aliases.includes(mention)) {
          entity.aliases.push(mention);
        }
        return entity;
      }

      // Check aliases
      for (const alias of entity.aliases) {
        if (EntityLinker.normalize(alias) === normalized) {
          this.aliasMap.set(normalized, id);
          return entity;
        }
      }

      // Fuzzy match: check if one contains the other (for "Google" vs "Google Inc")
      const normCanonical = EntityLinker.normalize(entity.canonicalName);
      if (
        (normalized.includes(normCanonical) || normCanonical.includes(normalized)) &&
        Math.abs(normalized.length - normCanonical.length) < 10
      ) {
        this.aliasMap.set(normalized, id);
        if (!entity.aliases.includes(mention)) {
          entity.aliases.push(mention);
        }
        return entity;
      }
    }

    // Create new entity
    const canonicalId = `entity_${this.entityMap.size}`;
    const entity: Entity = {
      mention,
      canonicalId,
      canonicalName: mention.trim(),
      type,
      confidence: 1.0,
      aliases: [mention],
    };

    this.entityMap.set(canonicalId, entity);
    this.aliasMap.set(normalized, canonicalId);

    return entity;
  }

  /**
   * Get entity by canonical ID
   */
  getEntity(canonicalId: string): Entity | undefined {
    return this.entityMap.get(canonicalId);
  }

  /**
   * Get all entities
   */
  getAllEntities(): Entity[] {
    return Array.from(this.entityMap.values());
  }

  /**
   * Merge two entities (when we discover they're the same)
   */
  merge(id1: string, id2: string): void {
    const entity1 = this.entityMap.get(id1);
    const entity2 = this.entityMap.get(id2);

    if (!entity1 || !entity2) return;

    // Merge into entity1
    entity1.aliases.push(...entity2.aliases);
    entity1.aliases = Array.from(new Set(entity1.aliases)); // deduplicate

    // Update all aliases of entity2 to point to entity1
    for (const alias of entity2.aliases) {
      const normalized = EntityLinker.normalize(alias);
      this.aliasMap.set(normalized, id1);
    }

    // Remove entity2
    this.entityMap.delete(id2);
  }
}

/**
 * Use LLM to disambiguate entities with context
 */
export async function disambiguateWithLLM(
  mention: string,
  context: string,
  candidates: Entity[],
  apiKey: string
): Promise<Entity | null> {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const candidateList = candidates
    .map((c, i) => `${i + 1}. ${c.canonicalName} (${c.type || "unknown type"})`)
    .join("\n");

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
            "You are an entity disambiguation expert. Given a mention and context, determine which candidate entity is being referred to. Respond with only the number of the correct candidate (1, 2, 3, etc.).",
        },
        {
          role: "user",
          content: `Context: ${context}\n\nMention: "${mention}"\n\nCandidates:\n${candidateList}\n\nWhich candidate?`,
        },
      ],
      temperature: 0.1,
      max_tokens: 10,
    }),
  });

  if (!response.ok) return candidates[0]; // fallback to first

  const data = await response.json();
  const answer = data.choices[0]?.message?.content || "1";
  const selected = parseInt(answer.trim()) - 1;

  return candidates[selected] || candidates[0];
}
