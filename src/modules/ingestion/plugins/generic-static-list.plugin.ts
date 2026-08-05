import { load } from "cheerio";
import { z } from "zod";
import type { RawPosting } from "@jobcodi/contracts";
import type { BuiltinCrawlPlugin, CrawlPluginContext } from "./builtin-crawl-plugin.js";

const selectorSchema = z.string().trim().min(1).max(300);

export const genericStaticListConfigSchema = z.object({
  itemSelector: selectorSchema,
  titleSelector: selectorSchema,
  linkSelector: selectorSchema,
  companySelector: selectorSchema,
  regionSelector: selectorSchema.optional(),
  employmentTypeSelector: selectorSchema.optional(),
  experienceSelector: selectorSchema.optional(),
  postedAtSelector: selectorSchema.optional(),
  closesAtSelector: selectorSchema.optional(),
  maxItems: z.number().int().min(1).max(100).optional(),
});

export type GenericStaticListConfig = z.infer<typeof genericStaticListConfigSchema>;

function isPublicHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (normalized === "localhost" || normalized.endsWith(".localhost") || normalized.endsWith(".local")) {
    return false;
  }
  if (/^127(?:\.\d{1,3}){3}$/.test(normalized) || normalized === "::1" || normalized === "0.0.0.0") {
    return false;
  }
  if (/^10(?:\.\d{1,3}){3}$/.test(normalized) || /^192\.168(?:\.\d{1,3}){2}$/.test(normalized)) {
    return false;
  }
  const private172 = /^172\.(\d{1,3})(?:\.\d{1,3}){2}$/.exec(normalized);
  if (private172 !== null) {
    const secondOctet = Number.parseInt(private172[1] ?? "", 10);
    return secondOctet < 16 || secondOctet > 31;
  }
  return !normalized.startsWith("169.254.") && !normalized.startsWith("fe80:");
}

interface SelectorRoot {
  find(selector: string): { first(): { text(): string } };
}

function textFor(item: SelectorRoot, selector: string | undefined): string | null {
  if (selector === undefined) {
    return null;
  }
  const text = item.find(selector).first().text().replaceAll(/\s+/g, " ").trim();
  return text.length > 0 ? text : null;
}

function dateFor(value: string | null): Date | null {
  if (value === null) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildExtractableText(values: readonly (string | null)[]): string | null {
  const text = values.filter((value): value is string => value !== null).join(" ");
  return text.length > 0 ? text : null;
}

export const genericStaticListPlugin: BuiltinCrawlPlugin<GenericStaticListConfig> = {
  id: "generic-static-list",
  displayName: "범용 정적 공고 목록",
  configSchema: genericStaticListConfigSchema,

  validateEntryUrl(url: URL): string | null {
    if (url.protocol !== "https:") {
      return "Entry URL must use HTTPS.";
    }
    if (url.username.length > 0 || url.password.length > 0 || !isPublicHostname(url.hostname)) {
      return "Entry URL must use a public hostname without credentials.";
    }
    return null;
  },

  extract(html: string, context: CrawlPluginContext, config: GenericStaticListConfig): readonly RawPosting[] {
    const parsedConfig = genericStaticListConfigSchema.safeParse(config);
    if (!parsedConfig.success) {
      return [];
    }

    const entryUrl = new URL(context.entryUrl);
    if (this.validateEntryUrl(entryUrl, parsedConfig.data) !== null) {
      return [];
    }

    try {
      const $ = load(html);
      return $(parsedConfig.data.itemSelector)
        .toArray()
        .slice(0, Math.min(parsedConfig.data.maxItems ?? 100, context.fetchContext.maxResults))
        .flatMap((element): readonly RawPosting[] => {
          const item = $(element);
          const title = textFor(item, parsedConfig.data.titleSelector);
          const companyName = textFor(item, parsedConfig.data.companySelector);
          const href = item.find(parsedConfig.data.linkSelector).first().attr("href");
          if (title === null || companyName === null || href === undefined || href.trim().length === 0) {
            return [];
          }

          const url = new URL(href, entryUrl);
          if (url.protocol !== "https:" || url.hostname !== entryUrl.hostname) {
            return [];
          }

          const regionText = textFor(item, parsedConfig.data.regionSelector);
          const employmentTypeText = textFor(item, parsedConfig.data.employmentTypeSelector);
          const experienceText = textFor(item, parsedConfig.data.experienceSelector);
          const postedAtText = textFor(item, parsedConfig.data.postedAtSelector);
          const closesAtText = textFor(item, parsedConfig.data.closesAtSelector);
          return [{
            sourceKey: url.toString(),
            title,
            companyName,
            url: url.toString(),
            regionText,
            employmentTypeText,
            experienceText,
            salaryText: null,
            jobCategoryText: null,
            employeeCount: null,
            isPublicSector: false,
            isForeignCompany: false,
            postedAt: dateFor(postedAtText),
            closesAt: dateFor(closesAtText),
            extractableText: buildExtractableText([title, companyName, regionText, employmentTypeText, experienceText]),
          }];
        });
    } catch {
      return [];
    }
  },
};
