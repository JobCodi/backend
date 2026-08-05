import { randomUUID } from "node:crypto";
import { Cascade, Collection, Entity, OneToMany, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { CrawlSiteEntryUrl } from "./crawl-site-entry-url.entity";

export type CrawlSiteStatus = "draft" | "pending_review" | "active" | "suspended";

@Entity({ tableName: "crawl_site" })
@Unique({ properties: ["sourceId"] })
export class CrawlSite {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "string", length: 64 })
  sourceId: string = `site_${this.id}`;

  @Property({ type: "text" })
  displayName!: string;

  @Property({ type: "string", length: 64 })
  pluginId!: string;

  @Property({ type: "json", columnType: "jsonb" })
  pluginConfig: unknown = {};

  @Property({ type: "text" })
  termsUrl!: string;

  @Property({ type: "string", length: 32 })
  status: CrawlSiteStatus = "draft";

  @Property({ type: "integer" })
  minIntervalMs = 2_000;

  @Property({ type: "datetime", nullable: true })
  approvedAt: Date | null = null;

  @Property({ type: "string", length: 128, nullable: true })
  approvedBy: string | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  @OneToMany(() => CrawlSiteEntryUrl, (entryUrl) => entryUrl.site, { cascade: [Cascade.ALL] })
  entryUrls = new Collection<CrawlSiteEntryUrl>(this);
}
