import { randomUUID } from "node:crypto";
import { Entity, Index, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";

/**
 * `job_posting` (data-model.md). The full posting body is never stored —
 * only structured metadata, extracted keywords, and a `contentHash` for
 * change detection (ingestion.md §5, Rules.md §5).
 */
@Entity({ tableName: "job_posting" })
@Unique({ properties: ["sourceId", "sourceKey"] })
@Index({ properties: ["dedupeKey"] })
@Index({ properties: ["status", "closesAt"] })
@Index({ properties: ["jobFamily", "regionCode", "companySize"] })
export class JobPosting {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "string", length: 64 })
  sourceId!: string;

  @Property({ type: "string", length: 256 })
  sourceKey!: string;

  @Property({ type: "string", length: 64 })
  dedupeKey!: string;

  @ManyToOne(() => JobPosting, { nullable: true })
  duplicateOf: JobPosting | null = null;

  @Property({ type: "text" })
  title!: string;

  @Property({ type: "text" })
  companyName!: string;

  @Property({ type: "text" })
  companyNameRaw!: string;

  @Property({ type: "string", length: 16, nullable: true })
  companySize: string | null = null;

  @Property({ type: "boolean" })
  companySizeInferred = false;

  @Property({ type: "string", length: 32, nullable: true })
  jobFamily: string | null = null;

  @Property({ type: "array" })
  roles: string[] = [];

  @Property({ type: "string", length: 16, nullable: true })
  regionCode: string | null = null;

  @Property({ type: "string", length: 128, nullable: true })
  regionDetail: string | null = null;

  @Property({ type: "string", length: 16, nullable: true })
  employmentType: string | null = null;

  @Property({ type: "array" })
  experienceLevels: string[] = [];

  @Property({ type: "string", length: 16, nullable: true })
  experienceRequirementKind: string | null = null;

  @Property({ type: "integer", nullable: true })
  minExperienceYears: number | null = null;

  @Property({ type: "integer", nullable: true })
  maxExperienceYears: number | null = null;

  @Property({ type: "array" })
  workModes: string[] = [];

  @Property({ type: "array" })
  workScheduleFlags: string[] = [];

  @Property({ type: "array" })
  exclusionFlags: string[] = [];

  @Property({ type: "integer", nullable: true })
  salaryMin: number | null = null;

  @Property({ type: "integer", nullable: true })
  salaryMax: number | null = null;

  @Property({ type: "text", nullable: true })
  salaryText: string | null = null;

  @Property({ type: "array" })
  techStack: string[] = [];

  @Property({ type: "array" })
  keywords: string[] = [];

  @Property({ type: "text" })
  url!: string;

  @Property({ type: "datetime", nullable: true })
  postedAt: Date | null = null;

  @Property({ type: "datetime", nullable: true })
  closesAt: Date | null = null;

  @Property({ type: "boolean" })
  isRolling = false;

  @Property({ type: "string", length: 64 })
  contentHash!: string;

  @Property({ type: "string", length: 16 })
  status = "open";

  @Property({ type: "integer" })
  missedCount = 0;

  @Property({ type: "datetime" })
  firstSeenAt: Date = new Date();

  @Property({ type: "datetime" })
  lastSeenAt: Date = new Date();
}
