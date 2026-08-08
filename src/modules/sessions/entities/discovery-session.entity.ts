import { randomUUID } from "node:crypto";
import { Collection, Entity, Index, OneToMany, PrimaryKey, Property } from "@mikro-orm/core";
import { DiscoveryTurn } from "../../discovery/entities/discovery-turn.entity";
import { SearchCriteriaVersion } from "../../criteria/entities/search-criteria-version.entity";

/**
 * `discovery_session` (data-model.md). `status` is stored as plain text —
 * not a DB enum — because the valid values live in `@jobcodi/contracts`
 * (`SESSION_STATUSES`), an ESM-only internal module the root NestJS app cannot statically
 * import (Rules.md §1.2). Services validate the value against the
 * contracts zod schema before persisting; see `SessionsService`.
 */
@Entity({ tableName: "discovery_session" })
@Index({ properties: ["status", "createdAt"] })
@Index({ properties: ["expiresAt"] })
export class DiscoverySession {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "string", length: 32 })
  status = "interviewing";

  /** `GoalInput` payload, validated against `@jobcodi/contracts` before write. */
  @Property({ type: "json", columnType: "jsonb" })
  goalInput!: unknown;

  /** Owner ID exists only for authenticated profile sessions; anonymous flows remain unowned. */
  @Property({ type: "string", length: 36, nullable: true })
  ownerUserId: string | null = null;

  @Property({ type: "integer" })
  turnIndex = 0;

  /** Accumulated `Partial<SearchCriteria>` (`CriteriaPatch`), turn over turn. */
  @Property({ type: "json", columnType: "jsonb" })
  criteriaDraft: unknown = {};

  /** Per-field origin tracking (`CriteriaSources`). */
  @Property({ type: "json", columnType: "jsonb" })
  criteriaSources: unknown = {};

  @Property({ type: "array" })
  filledSlots: string[] = [];

  @Property({ type: "integer" })
  agentFailures = 0;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  @Property({ type: "datetime" })
  expiresAt: Date;

  @OneToMany(() => DiscoveryTurn, (turn) => turn.session)
  turns = new Collection<DiscoveryTurn>(this);

  @OneToMany(() => SearchCriteriaVersion, (version) => version.session)
  criteriaVersions = new Collection<SearchCriteriaVersion>(this);

  constructor(expiresAt: Date) {
    this.expiresAt = expiresAt;
  }
}
