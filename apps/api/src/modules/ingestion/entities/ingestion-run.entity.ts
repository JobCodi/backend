import { randomUUID } from "node:crypto";
import { Entity, PrimaryKey, Property } from "@mikro-orm/core";

/** `ingestion_run` (data-model.md). Response bodies are never stored in `errors` (Rules.md §5). */
@Entity({ tableName: "ingestion_run" })
export class IngestionRun {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "string", length: 16 })
  trigger!: string;

  @Property({ type: "string", length: 64 })
  sourceId!: string;

  @Property({ type: "string", length: 16 })
  status = "running";

  @Property({ type: "text", nullable: true })
  skipReason: string | null = null;

  @Property({ type: "json", columnType: "jsonb" })
  query: unknown = {};

  @Property({ type: "integer" })
  fetchedCount = 0;

  @Property({ type: "integer" })
  upsertedCount = 0;

  /** `{ stage, message, url? }[]`. */
  @Property({ type: "json", columnType: "jsonb" })
  errors: unknown = [];

  @Property({ type: "datetime" })
  startedAt: Date = new Date();

  @Property({ type: "datetime", nullable: true })
  finishedAt: Date | null = null;
}
