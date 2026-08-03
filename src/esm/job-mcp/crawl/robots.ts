/**
 * Minimal robots.txt parser and matcher (ingestion.md §4.1).
 *
 * - Finds the group matching our User-Agent token; falls back to `*`.
 * - `Disallow: /` on the matched group blocks the whole domain.
 * - Longest matching path wins; on a length tie, `Allow` wins over `Disallow`.
 */

export interface RobotsRule {
  readonly type: "allow" | "disallow";
  readonly path: string;
}

export interface RobotsGroup {
  readonly agents: readonly string[];
  readonly rules: readonly RobotsRule[];
  readonly crawlDelaySeconds: number | null;
}

export function parseRobotsTxt(text: string): readonly RobotsGroup[] {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/#.*$/, "").trim());

  const groups: RobotsGroup[] = [];
  let currentAgents: string[] = [];
  let currentRules: RobotsRule[] = [];
  let currentDelay: number | null = null;
  let sawRuleSinceLastAgent = false;

  const flush = (): void => {
    if (currentAgents.length > 0) {
      groups.push({ agents: currentAgents, rules: currentRules, crawlDelaySeconds: currentDelay });
    }
    currentAgents = [];
    currentRules = [];
    currentDelay = null;
    sawRuleSinceLastAgent = false;
  };

  for (const line of lines) {
    if (line.length === 0) {
      continue;
    }
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) {
      continue;
    }
    const field = line.slice(0, separatorIndex).trim().toLowerCase();
    const value = line.slice(separatorIndex + 1).trim();

    if (field === "user-agent") {
      if (sawRuleSinceLastAgent) {
        flush();
      }
      currentAgents.push(value.toLowerCase());
    } else if (field === "disallow" && value.length > 0) {
      currentRules.push({ type: "disallow", path: value });
      sawRuleSinceLastAgent = true;
    } else if (field === "disallow") {
      // Empty Disallow means "allow everything" — no rule needed.
      sawRuleSinceLastAgent = true;
    } else if (field === "allow") {
      currentRules.push({ type: "allow", path: value });
      sawRuleSinceLastAgent = true;
    } else if (field === "crawl-delay") {
      const seconds = Number.parseFloat(value);
      if (!Number.isNaN(seconds)) {
        currentDelay = seconds;
      }
      sawRuleSinceLastAgent = true;
    }
  }
  flush();

  return groups;
}

export function selectGroup(
  groups: readonly RobotsGroup[],
  userAgentToken: string,
): RobotsGroup | null {
  const token = userAgentToken.toLowerCase();
  const specific = groups.find((group) => group.agents.some((agent) => agent !== "*" && token.includes(agent)));
  if (specific !== undefined) {
    return specific;
  }
  const wildcard = groups.find((group) => group.agents.includes("*"));
  return wildcard ?? null;
}

export function isPathAllowed(group: RobotsGroup | null, path: string): boolean {
  if (group === null) {
    return true;
  }

  let bestMatch: RobotsRule | null = null;
  for (const rule of group.rules) {
    if (!path.startsWith(rule.path)) {
      continue;
    }
    if (bestMatch === null || rule.path.length > bestMatch.path.length) {
      bestMatch = rule;
    } else if (rule.path.length === bestMatch.path.length && rule.type === "allow") {
      bestMatch = rule;
    }
  }

  if (bestMatch === null) {
    return true;
  }
  return bestMatch.type === "allow";
}

export function isDomainFullyDisallowed(group: RobotsGroup | null): boolean {
  return !isPathAllowed(group, "/");
}
