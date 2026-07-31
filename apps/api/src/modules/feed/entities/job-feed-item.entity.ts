import { randomUUID } from "node:crypto";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { JobPosting } from "../../jobs/entities/job-posting.entity";
import { JobFeed } from "./job-feed.entity";

/**
 * `job_feed_item` (data-model.md). `reasons` is required and validated
 * non-empty by the scoring service before insert — Rules.md §6 treats a
 * score without reasons as a contract violation.
 */
@Entity({ tableName: "job_feed_item" })
@Unique({ properties: ["feed", "posting"] })
@Unique({ properties: ["feed", "rank"] })
export class JobFeedItem {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => JobFeed)
  feed!: JobFeed;

  @ManyToOne(() => JobPosting)
  posting!: JobPosting;

  @Property({ type: "integer" })
  rank!: number;

  @Property({ type: "integer" })
  score!: number;

  /** `ScoreBreakdown`. */
  @Property({ type: "json", columnType: "jsonb" })
  scoreBreakdown: unknown = {};

  /** `MatchReason[]` — never empty. */
  @Property({ type: "json", columnType: "jsonb" })
  reasons: unknown = [];

  @Property({ type: "array" })
  duplicateSourceIds: string[] = [];
}
