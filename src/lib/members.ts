/**
 * Members data + validation.
 *
 * The raw list lives in `src/data/members.json` — that's the ONLY file
 * contributors touch. It is validated here with Zod at build time, so a
 * malformed entry fails `astro build` (and therefore CI) with a clear message
 * instead of silently shipping a broken card.
 */
import { z } from "zod";
import rawMembers from "../data/members.json" with { type: "json" };
import { duplicateMemberErrors, ringKey } from "./ring.ts";

/**
 * Free-text member fields. `<` and `>` are rejected so a value can't carry
 * markup into a page that inlines member data.
 */
function plainText(max: number, min?: number) {
  const schema = z.string().trim().max(max);
  const bounded = min ? schema.min(min) : schema;
  return bounded.refine((value) => !/[<>]/.test(value), {
    error: "cannot contain < or >",
  });
}

const URL_MESSAGE =
  "must be a full URL starting with http:// or https://, e.g. https://your-site.com";

/**
 * Full http(s) URL.
 *
 * Trim first, then require a literal `http://` or `https://` before Zod's
 * URL parser. That rejects `https:example.com`, which `new URL` accepts.
 * The scheme check aborts, so a bad value is one error. The character
 * check runs only after the URL check passes.
 */
const httpsUrl = z
  .string()
  .trim()
  .check(
    z.refine((value) => /^https?:\/\//i.test(value), {
      abort: true,
      error: URL_MESSAGE,
    }),
  )
  .pipe(
    z
      .url({
        protocol: /^https?$/,
        error: URL_MESSAGE,
      })
      .check(
        z.refine((value) => !/[<>\u0000-\u001f\u2028\u2029]/.test(value), {
          error: "cannot contain <, >, or control characters",
        }),
      ),
  );

type LinkIssue = {
  code?: string;
  message?: string;
  path?: PropertyKey[];
};

/** Generic union misses. A real failure has its own code (format, value, custom). */
const GENERIC_LINK_CODES = new Set(["invalid_type", "invalid_union"]);

function isSpecificLinkIssue(item: LinkIssue): boolean {
  return !!item.message && !!item.code && !GENERIC_LINK_CODES.has(item.code);
}

/**
 * Union failures in Zod 4 otherwise surface as "Invalid input".
 * The string branch is listed first. When its code is a real failure
 * (format, value, or custom) rather than invalid_type, use that message.
 * Otherwise prefer a nested field error.
 */
function linkUnionMessage(issue: { errors?: LinkIssue[][] }): string {
  const groups = issue.errors ?? [];
  const fromString = (groups[0] ?? []).find(isSpecificLinkIssue);
  if (fromString?.message) return fromString.message;

  const specific = groups
    .flat()
    .find((item) => isSpecificLinkIssue(item) && !!item.path?.length);
  if (specific?.message && specific.path) {
    return `${specific.path.join(".")}: ${specific.message}`;
  }
  return 'must be an http(s) URL, or { "url", "type" } where type is referred, collaborator, mentor, or friend';
}

/**
 * How one builder knows another. Directed, from the author's perspective.
 * Plain-string links (no type) normalise to a neutral "connection".
 */
export const relationshipType = z.enum([
  "referred",
  "collaborator",
  "mentor",
  "friend",
]);

export type RelationshipType = z.infer<typeof relationshipType>;

/** A link is either a bare URL (shorthand) or `{ url, type }`. */
const linkSchema = z.union(
  [httpsUrl, z.object({ url: httpsUrl, type: relationshipType.optional() })],
  { error: linkUnionMessage },
);

/** Canonical spellings so near-duplicate tags share one chip. */
const TAG_ALIASES: Record<string, string> = {
  "artificial-intelligence": "ai",
  fullstack: "full-stack",
  "machine-learning": "ml",
  "next-js": "nextjs",
  "next.js": "nextjs",
  "node-js": "nodejs",
  "node.js": "nodejs",
  postgresql: "postgres",
  "react-js": "react",
  "react.js": "react",
};

/** Long forms that normalize to this chip, so search can match "machine learning" or "full stack". */
export function tagAliasPhrases(tag: string): string[] {
  const phrases: string[] = [];
  for (const [alias, canonical] of Object.entries(TAG_ALIASES)) {
    if (canonical !== tag) continue;
    phrases.push(alias);
    const spaced = alias.replace(/-/g, " ");
    if (spaced !== alias) phrases.push(spaced);
  }
  const spacedCanonical = tag.replace(/-/g, " ");
  if (spacedCanonical !== tag) phrases.push(spacedCanonical);
  return phrases;
}

function normalizeTag(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return TAG_ALIASES[slug] ?? slug;
}

export const memberSchema = z.object({
  /** Display name. Required. */
  name: plainText(80, 1),
  /** Personal website. Required, must be a full http(s) URL. */
  website: httpsUrl,
  /** Optional title / affiliation, e.g. "SWE @ Shopify" or "Student · uOttawa". */
  role: plainText(100).optional(),
  /** Optional Ottawa neighbourhood or "Ottawa, ON". */
  location: plainText(60).optional(),
  /** Optional tags used by search & filtering. */
  tags: z
    .array(
      plainText(24, 1)
        .refine((value) => !value.includes(","), {
          error: "cannot contain a comma",
        })
        .transform(normalizeTag)
        .refine((value) => /[\p{L}\p{N}]/u.test(value), {
          error: "must contain a letter or number",
        }),
    )
    .max(10)
    .optional()
    .transform((tags) => (tags ? [...new Set(tags)] : tags)),
  /** Optional one-line bio (keep it short). */
  blurb: plainText(200).optional(),
  /** Optional avatar image URL. */
  avatar: httpsUrl.optional(),
  /** Optional links to other ring members (URL or `{ url, type }`). */
  links: z.array(linkSchema).max(10).optional(),
});

export type Member = z.infer<typeof memberSchema>;

/** A member enriched with derived, display-ready fields. */
export type RingMember = Member & {
  /** Stable slug derived from the name (used for ids / anchors). */
  id: string;
  /** Hostname of the website, for compact display (e.g. "ada.dev"). */
  domain: string;
  /** Ring key (lowercase host, no www, no scheme), used to match hops. */
  key: string;
  /** Position in the ring (0-based) and the human-friendly 1-based index. */
  index: number;
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function memberId(name: string, index: number): string {
  return slugify(name) || `member-${index + 1}`;
}

function hostOf(url: string): { domain: string; key: string } {
  const key = ringKey(url);
  if (!key) return { domain: url, key: url };
  return { domain: key, key };
}

const memberListSchema = z.array(memberSchema).superRefine((list, ctx) => {
  const errors = duplicateMemberErrors(
    list.map((member, index) => ({
      name: member.name,
      id: memberId(member.name, index),
      key: ringKey(member.website),
    })),
  );
  for (const message of errors) {
    ctx.addIssue({ code: "custom", message });
  }
});

/** Point a schema failure at the member's name, not only the array index. */
export function formatMemberIssue(
  issue: { path: readonly PropertyKey[]; message: string },
  list: readonly unknown[],
): string {
  const index = issue.path[0];
  const entry = typeof index === "number" ? list[index] : undefined;
  let name = "";
  if (entry && typeof entry === "object" && "name" in entry) {
    const raw = (entry as { name: unknown }).name;
    if (typeof raw === "string") name = raw.trim();
  }
  let located = "members";
  for (const segment of issue.path) {
    located +=
      typeof segment === "number" ? `[${segment}]` : `.${String(segment)}`;
  }
  const where = name ? `${name} (${located})` : located;
  return `  • ${where}: ${issue.message}`;
}

function validate(): Member[] {
  const result = memberListSchema.safeParse(rawMembers);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => formatMemberIssue(issue, rawMembers))
      .join("\n");
    throw new Error(
      "\n\n613 Webring — src/data/members.json failed validation:\n" +
        issues +
        "\n\nFix the entry above and try again. See CONTRIBUTING.md for the schema.\n",
    );
  }
  return result.data;
}

const validated = validate();

/** All members, in ring order, enriched with derived fields. */
export const members: RingMember[] = validated.map((m, index) => {
  const { domain, key } = hostOf(m.website);
  return {
    ...m,
    id: memberId(m.name, index),
    domain,
    key,
    index,
  };
});

export const memberCount = members.length;

/** All distinct tags across the ring, alphabetised. */
export const allTags: string[] = [
  ...new Set(members.flatMap((m) => m.tags ?? [])),
].sort((a, b) => a.localeCompare(b));

/** Relationship carried on an edge; untyped links become "connection". */
export type EdgeType = RelationshipType | "connection";

export type MemberEdge = { from: RingMember; to: RingMember; type: EdgeType };

export type NetworkNode = {
  id: string;
  name: string;
  domain: string;
  website: string;
  role?: string;
  tags?: string[];
};

export type NetworkEdge = { source: string; target: string; type: EdgeType };

function resolveLinks(): {
  memberEdges: MemberEdge[];
  networkGraph: { nodes: NetworkNode[]; edges: NetworkEdge[] };
} {
  const byKey = new Map(members.map((m) => [m.key, m]));
  const edges: MemberEdge[] = [];
  const errors: string[] = [];

  for (const member of members) {
    const rawLinks = member.links ?? [];
    const seen = new Set<string>();

    for (const raw of rawLinks) {
      // Normalise the two accepted shapes to `{ url, type }`.
      const { url, type }: { url: string; type: EdgeType } =
        typeof raw === "string"
          ? { url: raw, type: "connection" }
          : { url: raw.url, type: raw.type ?? "connection" };

      const { key } = hostOf(url);

      if (seen.has(key)) continue;
      seen.add(key);

      if (key === member.key) {
        errors.push(`  • ${member.name}: cannot link to yourself (${url})`);
        continue;
      }

      const target = byKey.get(key);
      if (!target) {
        errors.push(`  • ${member.name}: link target not in the ring (${url})`);
        continue;
      }

      edges.push({ from: member, to: target, type });
    }
  }

  if (errors.length > 0) {
    throw new Error(
      "\n\n613 Webring — src/data/members.json link validation failed:\n" +
        errors.join("\n") +
        "\n\nEach link must be another member's full website URL. See CONTRIBUTING.md.\n",
    );
  }

  const nodes: NetworkNode[] = members.map((m) => ({
    id: m.id,
    name: m.name,
    domain: m.domain,
    website: m.website,
    role: m.role,
    tags: m.tags,
  }));

  const networkEdges: NetworkEdge[] = edges.map((e) => ({
    source: e.from.id,
    target: e.to.id,
    type: e.type,
  }));

  return { memberEdges: edges, networkGraph: { nodes, edges: networkEdges } };
}

const { memberEdges, networkGraph } = resolveLinks();

/** All resolved directed edges between members. */
export { memberEdges };

/** Edge count across the network graph. */
export const linkCount = memberEdges.length;

/** Members with at least one outgoing or incoming link. */
export const membersWithLinks: RingMember[] = members.filter((m) =>
  memberEdges.some((e) => e.from.id === m.id || e.to.id === m.id),
);

/** Serializable graph payload for the network visualization. */
export { networkGraph };
