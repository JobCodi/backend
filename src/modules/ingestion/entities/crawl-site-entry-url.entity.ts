import { randomUUID } from "node:crypto";
import { Entity, Index, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { CrawlSite } from "./crawl-site.entity";

@Entity({ tableName: "crawl_site_entry_url" })
@Unique({ properties: ["site", "url"] })
@Index({ properties: ["hostname"] })
export class CrawlSiteEntryUrl {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => CrawlSite)
  site!: CrawlSite;

  @Property({ type: "text" })
  url!: string;

  @Property({ type: "string", length: 255 })
  hostname!: string;

  @Property({ type: "boolean" })
  enabled = true;

  @Property({ type: "datetime", nullable: true })
  lastCrawledAt: Date | null = null;

  @Property({ type: "text", nullable: true })
  etag: string | null = null;

  @Property({ type: "text", nullable: true })
  lastModified: string | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
