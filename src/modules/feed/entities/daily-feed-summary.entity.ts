import { randomUUID } from "node:crypto";
import { Entity, Index, PrimaryKey, Property, Unique } from "@mikro-orm/core";

@Entity({ tableName: "daily_feed_summary" })
@Unique({ properties: ["userId", "sessionId", "refreshDate"] })
@Index({ properties: ["userId", "generatedAt"] })
export class DailyFeedSummary {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "uuid" })
  userId = "";

  @Property({ type: "uuid" })
  sessionId = "";

  /** KST calendar day, stored as YYYY-MM-DD for one daily summary per profile. */
  @Property({ type: "string", length: 10 })
  refreshDate = "";

  @Property({ type: "integer" })
  newCount = 0;

  @Property({ type: "integer" })
  closingSoonCount = 0;

  @Property({ type: "integer" })
  removedCount = 0;

  @Property({ type: "datetime" })
  generatedAt: Date = new Date();
}
