import { load, type CheerioAPI } from "cheerio";
import type { RawPosting } from "../../contracts/index.js";
import type { FetchContext, IngestionError, NormalizedQuery, SourceAdapter, SourceCompliance, SourceSearchResult } from "../types.js";
import type { FetchLike } from "./http-utils.js";

function enabled(variable: string): boolean {
  return process.env[variable]?.trim().toLowerCase() === "true";
}

function asText(value: string | undefined): string | null {
  const text = value?.replaceAll(/\s+/g, " ").trim() ?? "";
  return text.length > 0 ? text : null;
}

function databaseText(value: string): string {
  return value.length <= 128 ? value : value.slice(0, 128);
}

async function fetchHtml(url: string, ctx: FetchContext, fetchImpl: FetchLike): Promise<{ readonly html: string } | { readonly error: IngestionError }> {
  try {
    const response = await fetchImpl(url, { signal: ctx.signal, headers: { Accept: "text/html", "User-Agent": ctx.userAgent } });
    if (!response.ok) return { error: { stage: "fetch", message: `Upstream responded with HTTP ${response.status}.`, url } };
    return { html: await response.text() };
  } catch (cause) {
    return { error: { stage: "fetch", message: cause instanceof Error ? cause.message : "Unknown fetch failure.", url } };
  }
}

function jobKoreaPosting(row: CheerioAPI, max: number): RawPosting[] {
  const postings: RawPosting[] = [];
  row('a[href*="/Recruit/GI_Read/"]').each((_, element) => {
    if (postings.length >= max) return false;
    const anchor = row(element);
    const title = asText(anchor.text());
    if (title === null || title.length < 4 || title === "관심기업") return;
    const container = anchor.closest("tr, li");
    const company = asText(container.find(".tplCo a, .company-name a").first().text());
    const href = anchor.attr("href");
    if (company === null || href === undefined) return;
    const url = new URL(href, "https://www.jobkorea.co.kr").toString();
    const key = /GI_Read\/(\d+)/.exec(url)?.[1] ?? url;
    const detail = asText(container.text()) ?? "";
    postings.push({ sourceKey: key, title, companyName: company, url, regionText: databaseText(detail), employmentTypeText: null, experienceText: detail, salaryText: null, jobCategoryText: detail, employeeCount: null, isPublicSector: false, isForeignCompany: false, postedAt: null, closesAt: null, extractableText: `${title} ${company} ${detail}` });
  });
  return postings;
}

export function createJobKoreaAdapter(options: { readonly fetchImpl?: FetchLike } = {}): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = "https://www.jobkorea.co.kr/recruit/joblist?tabType=recruit";
  const compliance: SourceCompliance = { termsUrl: "https://www.jobkorea.co.kr/about/terms", respectsRobotsTxt: true, requiresOptIn: true, minIntervalMs: 2_000 };
  return {
    id: "jobkorea", kind: "html-crawl", displayName: "잡코리아 공개 채용 목록", compliance,
    isEnabled: () => enabled("INGEST_JOBKOREA_CRAWL_ENABLED"),
    disabledReason: () => enabled("INGEST_JOBKOREA_CRAWL_ENABLED") ? null : "INGEST_JOBKOREA_CRAWL_ENABLED is not true (operator opt-in required).",
    async search(_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (!enabled("INGEST_JOBKOREA_CRAWL_ENABLED")) return { postings: [], errors: [] };
      const fetched = await fetchHtml(url, ctx, fetchImpl);
      if ("error" in fetched) return { postings: [], errors: [fetched.error] };
      return { postings: jobKoreaPosting(load(fetched.html), ctx.maxResults), errors: [] };
    },
  };
}

/** Jasoseol permits /recruit in robots.txt. It remains opt-in because the site can reject unidentified automated traffic. */
export function createJasoseolAdapter(options: { readonly fetchImpl?: FetchLike } = {}): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = "https://jasoseol.com/recruit";
  const compliance: SourceCompliance = { termsUrl: "https://jasoseol.com/terms", respectsRobotsTxt: true, requiresOptIn: true, minIntervalMs: 2_000 };
  return {
    id: "jasoseol", kind: "html-crawl", displayName: "자소설닷컴 공개 채용 목록", compliance,
    isEnabled: () => enabled("INGEST_JASOSEOL_CRAWL_ENABLED"),
    disabledReason: () => enabled("INGEST_JASOSEOL_CRAWL_ENABLED") ? null : "INGEST_JASOSEOL_CRAWL_ENABLED is not true (operator opt-in required).",
    async search(_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (!enabled("INGEST_JASOSEOL_CRAWL_ENABLED")) return { postings: [], errors: [] };
      const fetched = await fetchHtml(url, ctx, fetchImpl);
      if ("error" in fetched) return { postings: [], errors: [fetched.error] };
      const $ = load(fetched.html); const postings: RawPosting[] = [];
      $("a[href*='/recruit/']").each((_, element) => {
        if (postings.length >= ctx.maxResults) return false;
        const link = $(element); const title = asText(link.text()); const href = link.attr("href");
        if (title === null || title.length < 4 || href === undefined || href === "/recruit") return;
        const card = link.closest("article, li, div"); const text = asText(card.text()) ?? "";
        const company = asText(card.find("[class*='company']").first().text()) ?? title.split(" ")[0] ?? "자소설닷컴 공고";
        const absolute = new URL(href, url).toString();
        postings.push({ sourceKey: absolute, title, companyName: company, url: absolute, regionText: databaseText(text), employmentTypeText: null, experienceText: text, salaryText: null, jobCategoryText: text, employeeCount: null, isPublicSector: false, isForeignCompany: false, postedAt: null, closesAt: null, extractableText: `${title} ${company} ${text}` });
      });
      return { postings, errors: [] };
    },
  };
}
