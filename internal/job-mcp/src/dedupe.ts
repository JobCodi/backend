import { createHash } from "node:crypto";
import { SOURCE_KIND_TRUST, type NormalizedPosting, type SourceKind } from "../../contracts/src/index.js";
import { normalizeCompanyName } from "./normalize.js";

/**
 * Dedupe key algorithm (ingestion.md §7):
 *
 *   dedupeKey = sha256(normalizeCompany(companyName) + "|" + normalizeTitle(title) + "|" + (regionCode ?? ""))
 *
 * `normalizeTitle` lowercases, collapses whitespace/punctuation, strips
 * parenthetical content, and drops experience/employment-type suffixes so
 * that "백엔드 개발자 (신입/경력) [정규직]" collapses to "백엔드 개발자".
 */

const EXPERIENCE_OR_EMPLOYMENT_SUFFIX_TERMS = [
  "신입",
  "경력",
  "무관",
  "정규직",
  "계약직",
  "인턴",
  "체험형",
  "수시채용",
  "채용",
];

export function normalizeTitle(title: string): string {
  let normalized = title.toLowerCase();
  // Strip bracketed/parenthesized content: (), [], {}
  normalized = normalized.replace(/[([{][^)\]}]*[)\]}]/g, " ");
  // Drop residual employment/experience terms that survive outside brackets.
  for (const term of EXPERIENCE_OR_EMPLOYMENT_SUFFIX_TERMS) {
    normalized = normalized.split(term).join(" ");
  }
  // Normalize punctuation/whitespace.
  normalized = normalized.replace(/[·•\-_/\\|,.!?~^]/g, " ");
  normalized = normalized.replace(/\s+/g, " ").trim();
  return normalized;
}

export function computeDedupeKey(
  companyName: string,
  title: string,
  regionCode: string | null,
): string {
  const payload = `${normalizeCompanyName(companyName)}|${normalizeTitle(title)}|${regionCode ?? ""}`;
  return createHash("sha256").update(payload).digest("hex");
}

/** Attaches the computed `dedupeKey` to a normalized posting. */
export function withDedupeKey(posting: NormalizedPosting): NormalizedPosting {
  return {
    ...posting,
    dedupeKey: computeDedupeKey(posting.companyName, posting.title, posting.regionCode),
  };
}

export interface DedupeCandidate {
  readonly posting: NormalizedPosting;
  readonly sourceKind: SourceKind;
}

export interface DedupeGroup {
  readonly representative: NormalizedPosting;
  readonly duplicateSourceIds: readonly string[];
}

/**
 * Groups postings by `dedupeKey` and picks one representative per group.
 * Representative selection (ingestion.md §7):
 *   official-api > ats-api > html-crawl; ties broken by most recent postedAt.
 */
export function groupByDedupeKey(candidates: readonly DedupeCandidate[]): readonly DedupeGroup[] {
  const groups = new Map<string, DedupeCandidate[]>();
  for (const candidate of candidates) {
    const key = candidate.posting.dedupeKey;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, [candidate]);
    } else {
      existing.push(candidate);
    }
  }

  const result: DedupeGroup[] = [];
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => {
      const trustDiff = SOURCE_KIND_TRUST[b.sourceKind] - SOURCE_KIND_TRUST[a.sourceKind];
      if (trustDiff !== 0) {
        return trustDiff;
      }
      const aTime = a.posting.postedAt?.getTime() ?? 0;
      const bTime = b.posting.postedAt?.getTime() ?? 0;
      return bTime - aTime;
    });
    const [best, ...rest] = sorted;
    if (best === undefined) {
      continue;
    }
    result.push({
      representative: best.posting,
      duplicateSourceIds: rest.map((entry) => entry.posting.sourceId),
    });
  }
  return result;
}
