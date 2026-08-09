import { randomUUID } from "node:crypto";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { JobPosting } from "../../jobs/entities/job-posting.entity";

export type JobPreference = "saved" | "excluded";

@Entity({ tableName: "user_job_preference" })
@Unique({ properties: ["userId", "job"] })
export class UserJobPreference {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "uuid" })
  userId = "";

  @ManyToOne(() => JobPosting, { deleteRule: "cascade" })
  job: JobPosting | null = null;

  @Property({ type: "string", length: 8 })
  preference: JobPreference = "saved";

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
