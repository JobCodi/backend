import { randomUUID } from "node:crypto";
import { Collection, Entity, ManyToOne, OneToMany, PrimaryKey, Property } from "@mikro-orm/core";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";
import { SearchCriteriaVersion } from "../../criteria/entities/search-criteria-version.entity";
import { JobFeedItem } from "./job-feed-item.entity";

/** `job_feed` (data-model.md). One row per collection run for a session. */
@Entity({ tableName: "job_feed" })
export class JobFeed {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => DiscoverySession)
  session!: DiscoverySession;

  @ManyToOne(() => SearchCriteriaVersion)
  criteria!: SearchCriteriaVersion;

  @Property({ type: "string", length: 16 })
  status = "collecting";

  @Property({ type: "integer" })
  totalCount = 0;

  /** `SourceSummaryEntry[]`. */
  @Property({ type: "json", columnType: "jsonb" })
  sourceSummary: unknown = [];

  @Property({ type: "datetime", nullable: true })
  generatedAt: Date | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", nullable: true })
  lastRefreshedAt: Date | null = null;

  @OneToMany(() => JobFeedItem, (item) => item.feed)
  items = new Collection<JobFeedItem>(this);
}
