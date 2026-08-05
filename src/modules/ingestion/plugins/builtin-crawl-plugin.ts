import { z } from "zod";
import type { RawPosting } from "@jobcodi/contracts";
import type { FetchContext } from "@jobcodi/job-mcp";

export interface CrawlPluginContext {
  readonly siteId: string;
  readonly sourceId: string;
  readonly entryUrl: string;
  readonly fetchContext: FetchContext;
}

export interface BuiltinCrawlPlugin<Config> {
  readonly id: string;
  readonly displayName: string;
  readonly configSchema: z.ZodType<Config>;
  validateEntryUrl(url: URL, config: Config): string | null;
  extract(html: string, context: CrawlPluginContext, config: Config): readonly RawPosting[];
}

export interface BuiltinCrawlPluginDescriptor {
  readonly id: string;
  readonly displayName: string;
}
