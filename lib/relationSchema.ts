/**
 * Relation Schema and Ontology for Knowledge Graph
 * Normalizes free-form relations to canonical types
 */

export interface RelationType {
  canonical: string; // canonical relation name
  aliases: string[]; // alternative phrasings
  inverseOf?: string; // inverse relation (e.g., "founded_by" inverse of "founded")
  domain?: string; // expected subject type
  range?: string; // expected object type
}

export const RELATION_ONTOLOGY: RelationType[] = [
  // Organization relations
  {
    canonical: "founded_by",
    aliases: ["founded by", "created by", "established by", "started by"],
    inverseOf: "founded",
    domain: "Organization",
    range: "Person",
  },
  {
    canonical: "founded",
    aliases: ["founded", "created", "established", "started"],
    inverseOf: "founded_by",
    domain: "Person",
    range: "Organization",
  },
  {
    canonical: "works_for",
    aliases: [
      "works for",
      "works at",
      "employed by",
      "employee of",
      "works in",
      "member of",
    ],
    inverseOf: "employs",
    domain: "Person",
    range: "Organization",
  },
  {
    canonical: "employs",
    aliases: ["employs", "hires", "has employee"],
    inverseOf: "works_for",
    domain: "Organization",
    range: "Person",
  },
  {
    canonical: "ceo_of",
    aliases: ["ceo of", "chief executive of", "leads", "heads"],
    domain: "Person",
    range: "Organization",
  },
  {
    canonical: "located_in",
    aliases: [
      "located in",
      "based in",
      "headquarters in",
      "situated in",
      "from",
      "in",
    ],
    domain: "Organization",
    range: "Location",
  },

  // Person relations
  {
    canonical: "collaborated_with",
    aliases: [
      "collaborated with",
      "worked with",
      "partnered with",
      "co-authored with",
      "cooperated with",
    ],
    domain: "Person",
    range: "Person",
  },
  {
    canonical: "advisor_of",
    aliases: ["advisor of", "mentor of", "supervises", "guides"],
    inverseOf: "advised_by",
    domain: "Person",
    range: "Person",
  },
  {
    canonical: "advised_by",
    aliases: ["advised by", "mentored by", "supervised by", "guided by"],
    inverseOf: "advisor_of",
    domain: "Person",
    range: "Person",
  },

  // Research/Academic relations
  {
    canonical: "authored",
    aliases: ["authored", "wrote", "published", "created work"],
    domain: "Person",
    range: "Work",
  },
  {
    canonical: "researches",
    aliases: ["researches", "studies", "investigates", "works on"],
    domain: "Person",
    range: "Topic",
  },
  {
    canonical: "affiliated_with",
    aliases: [
      "affiliated with",
      "associated with",
      "member of",
      "belongs to",
    ],
    domain: "Person",
    range: "Organization",
  },

  // General relations
  {
    canonical: "part_of",
    aliases: ["part of", "component of", "belongs to", "within"],
  },
  {
    canonical: "related_to",
    aliases: ["related to", "connected to", "associated with", "linked to"],
  },
];

export class RelationNormalizer {
  private aliasMap = new Map<string, string>(); // normalized alias -> canonical

  constructor() {
    // Build alias map
    for (const relType of RELATION_ONTOLOGY) {
      const canonical = relType.canonical;
      for (const alias of relType.aliases) {
        const normalized = this.normalize(alias);
        this.aliasMap.set(normalized, canonical);
      }
    }
  }

  /**
   * Normalize relation text
   */
  private normalize(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[_-]/g, " ")
      .replace(/\s+/g, " ");
  }

  /**
   * Map a free-form relation to canonical type
   */
  canonicalize(relation: string): string {
    const normalized = this.normalize(relation);

    // Exact match
    if (this.aliasMap.has(normalized)) {
      return this.aliasMap.get(normalized)!;
    }

    // Fuzzy match: check if any alias is contained
    for (const [alias, canonical] of this.aliasMap.entries()) {
      if (normalized.includes(alias) || alias.includes(normalized)) {
        return canonical;
      }
    }

    // No match: return normalized version with underscores
    return normalized.replace(/\s+/g, "_");
  }

  /**
   * Get relation type info
   */
  getRelationType(canonical: string): RelationType | undefined {
    return RELATION_ONTOLOGY.find((r) => r.canonical === canonical);
  }

  /**
   * Check if relation is valid for given entity types
   */
  isValidForTypes(
    canonical: string,
    subjectType?: string,
    objectType?: string
  ): boolean {
    const relType = this.getRelationType(canonical);
    if (!relType) return true; // unknown relations always valid

    if (relType.domain && subjectType && relType.domain !== subjectType) {
      return false;
    }

    if (relType.range && objectType && relType.range !== objectType) {
      return false;
    }

    return true;
  }

  /**
   * Get inverse relation if it exists
   */
  getInverse(canonical: string): string | undefined {
    const relType = this.getRelationType(canonical);
    return relType?.inverseOf;
  }
}
