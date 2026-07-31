import { randomUUID } from "node:crypto";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";

/**
 * `discovery_turn` (data-model.md). The answer text is stored (needed to
 * show criteria-field provenance and to resume an abandoned session) but
 * never logged — see overview.md §6.
 */
@Entity({ tableName: "discovery_turn" })
@Unique({ properties: ["session", "index"] })
export class DiscoveryTurn {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => DiscoverySession)
  session!: DiscoverySession;

  @Property({ type: "integer" })
  index!: number;

  @Property({ type: "string", length: 32 })
  slot!: string;

  @Property({ type: "text" })
  question!: string;

  @Property({ type: "json", columnType: "jsonb" })
  choices: unknown = [];

  @Property({ type: "text", nullable: true })
  answer: string | null = null;

  @Property({ type: "json", columnType: "jsonb" })
  criteriaPatch: unknown = {};

  @Property({ type: "integer", nullable: true })
  estimatedCount: number | null = null;

  @Property({ type: "integer", nullable: true })
  latencyMs: number | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();
}
