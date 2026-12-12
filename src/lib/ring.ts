/**
 * Ring navigation.
 *
 * Every comparison uses one key: lowercase host, no leading "www.", no
 * scheme, no path, and no trailing slash. A non-default port is kept.
 */

export type RingStop = {
  key: string;
  website: string;
};

export type RingIdentity = {
  name: string;
  id: string;
  key: string;
};

/** Match key for a member site or a hop URL. Empty when the URL cannot be parsed. */
export function ringKey(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return url.port ? `${host}:${url.port}` : host;
  } catch {
    return "";
  }
}

/**
 * Previous, next, or random member.
 *
 * Next and prev wrap. A single member hops to itself. Random never returns
 * the caller's own site when another member exists. A blank site (no caller)
 * gets a random hop. A site that was sent but is not on the ring does not.
 */
export function resolveHop(
  stops: readonly RingStop[],
  input: {
    dir?: string | null;
    site?: string | null;
    random?: () => number;
  },
): RingStop | null {
  const count = stops.length;
  if (count === 0) return null;

  const dir = (input.dir || "next").toLowerCase();
  const rawSite = input.site?.trim() ?? "";
  const siteAbsent = rawSite === "";
  const from = siteAbsent ? "" : ringKey(rawSite);
  const index = from ? stops.findIndex((stop) => stop.key === from) : -1;
  const random = input.random ?? Math.random;

  if (dir === "random") {
    return stops[pickIndex(count, index, random)];
  }

  if (index >= 0) {
    const step = dir === "prev" ? -1 : 1;
    return stops[(index + step + count) % count];
  }

  if (siteAbsent) {
    return stops[pickIndex(count, -1, random)];
  }

  return null;
}

/** Names of members that share a ring key or a slug. */
export function duplicateMemberErrors(
  entries: readonly RingIdentity[],
): string[] {
  const errors: string[] = [];
  const byKey = new Map<string, string[]>();
  const byId = new Map<string, string[]>();

  for (const entry of entries) {
    if (entry.key) {
      const names = byKey.get(entry.key) ?? [];
      names.push(entry.name);
      byKey.set(entry.key, names);
    }
    const idNames = byId.get(entry.id) ?? [];
    idNames.push(entry.name);
    byId.set(entry.id, idNames);
  }

  for (const [key, names] of byKey) {
    if (names.length > 1) {
      errors.push(`duplicate website ${key}: ${names.join(", ")}`);
    }
  }
  for (const [id, names] of byId) {
    if (names.length > 1) {
      errors.push(`duplicate member id "${id}": ${names.join(", ")}`);
    }
  }
  return errors;
}

function pickIndex(count: number, avoid: number, random: () => number): number {
  if (count === 1) return 0;

  let choice = Math.floor(random() * count);
  if (avoid < 0) return clampIndex(choice, count);

  let guard = 0;
  while (choice === avoid && guard < 8) {
    choice = Math.floor(random() * count);
    guard += 1;
  }
  if (choice === avoid) return (avoid + 1) % count;
  return clampIndex(choice, count);
}

function clampIndex(choice: number, count: number): number {
  if (!Number.isFinite(choice)) return 0;
  if (choice < 0) return 0;
  if (choice >= count) return count - 1;
  return choice;
}
