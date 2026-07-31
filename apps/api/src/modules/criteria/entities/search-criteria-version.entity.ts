import { randomUUID } from "node:crypto";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";

/** `search_criteria` (data-model.md). Each user edit creates a new version. */
@Entity({ tableName: "search_criteria" })
@Unique({ properties: ["session", "version"] })
export class SearchCriteriaVersion {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => DiscoverySession)
  session!: DiscoverySession;

  @Property({ type: "integer" })
  version!: number;

  /** `SearchCriteria`, validated against `@jobcodi/contracts` before write. */
  @Property({ type: "json", columnType: "jsonb" })
  payload!: unknown;

  /** `CriteriaSources` — per-field origin. */
  @Property({ type: "json", columnType: "jsonb" })
  sources: unknown = {};

  @Property({ type: "text", nullable: true })
  rationale: string | null = null;

  /** Slots the discovery interview never filled (fallback defaults were used) — shown to the user (PRD §4.1). */
  @Property({ type: "array" })
  unfilledSlots: string[] = [];

  @Property({ type: "datetime", nullable: true })
  confirmedAt: Date | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();
}
