import { randomUUID } from "node:crypto";
import { Entity, Index, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { JobPosting } from "../../jobs/entities/job-posting.entity";

export const APPLICATION_STATUSES = ["reviewing", "planned", "applied", "closed"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

@Entity({ tableName: "user_job_application" })
@Unique({ properties: ["userId", "job"] })
@Index({ properties: ["userId", "status"] })
export class UserJobApplication {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "uuid" })
  userId = "";

  @ManyToOne(() => JobPosting, { deleteRule: "cascade" })
  job: JobPosting | null = null;

  @Property({ type: "string", length: 16 })
  status: ApplicationStatus = "reviewing";

  @Property({ type: "datetime", nullable: true })
  plannedAt: Date | null = null;

  @Property({ type: "datetime", nullable: true })
  appliedAt: Date | null = null;

  @Property({ type: "text", nullable: true })
  note: string | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
