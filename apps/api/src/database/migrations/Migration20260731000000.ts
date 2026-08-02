import { Migration } from "@mikro-orm/migrations";

/**
 * Initial schema for all seven entities in data-model.md. Hand-written
 * (not CLI-generated) because this environment has no reachable Postgres
 * to generate/verify a migration against — see the final report for exact
 * verification steps the user should run locally
 * (`docker compose up -d postgres` + `pnpm --filter @jobcodi/api migration:up`).
 */
export class Migration20260731000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table "discovery_session" (
        "id" uuid not null,
        "status" varchar(32) not null default 'interviewing',
        "goal_input" jsonb not null,
        "turn_index" int not null default 0,
        "criteria_draft" jsonb not null default '{}',
        "criteria_sources" jsonb not null default '{}',
        "filled_slots" text[] not null default '{}',
        "agent_failures" int not null default 0,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "expires_at" timestamptz not null,
        constraint "discovery_session_pkey" primary key ("id")
      );
    `);
    this.addSql(`create index "discovery_session_status_created_at_index" on "discovery_session" ("status", "created_at");`);
    this.addSql(`create index "discovery_session_expires_at_index" on "discovery_session" ("expires_at");`);

    this.addSql(`
      create table "discovery_turn" (
        "id" uuid not null,
        "session_id" uuid not null,
        "index" int not null,
        "slot" varchar(32) not null,
        "question" text not null,
        "choices" jsonb not null default '[]',
        "answer" text null,
        "criteria_patch" jsonb not null default '{}',
        "estimated_count" int null,
        "latency_ms" int null,
        "created_at" timestamptz not null default now(),
        constraint "discovery_turn_pkey" primary key ("id")
      );
    `);
    this.addSql(`
      alter table "discovery_turn" add constraint "discovery_turn_session_id_foreign"
        foreign key ("session_id") references "discovery_session" ("id") on update cascade on delete cascade;
    `);
    this.addSql(`create unique index "discovery_turn_session_id_index_unique" on "discovery_turn" ("session_id", "index");`);

    this.addSql(`
      create table "search_criteria" (
        "id" uuid not null,
        "session_id" uuid not null,
        "version" int not null,
        "payload" jsonb not null,
        "sources" jsonb not null default '{}',
        "rationale" text null,
        "unfilled_slots" text[] not null default '{}',
        "confirmed_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        constraint "search_criteria_pkey" primary key ("id")
      );
    `);
    this.addSql(`
      alter table "search_criteria" add constraint "search_criteria_session_id_foreign"
        foreign key ("session_id") references "discovery_session" ("id") on update cascade on delete cascade;
    `);
    this.addSql(`create unique index "search_criteria_session_id_version_unique" on "search_criteria" ("session_id", "version");`);

    this.addSql(`
      create table "job_posting" (
        "id" uuid not null,
        "source_id" varchar(64) not null,
        "source_key" varchar(256) not null,
        "dedupe_key" varchar(64) not null,
        "duplicate_of_id" uuid null,
        "title" text not null,
        "company_name" text not null,
        "company_name_raw" text not null,
        "company_size" varchar(16) null,
        "company_size_inferred" boolean not null default false,
        "job_family" varchar(32) null,
        "roles" text[] not null default '{}',
        "region_code" varchar(16) null,
        "region_detail" varchar(128) null,
        "employment_type" varchar(16) null,
        "experience_levels" text[] not null default '{}',
        "min_experience_years" int null,
        "salary_min" int null,
        "salary_max" int null,
        "salary_text" text null,
        "tech_stack" text[] not null default '{}',
        "keywords" text[] not null default '{}',
        "url" text not null,
        "posted_at" timestamptz null,
        "closes_at" timestamptz null,
        "is_rolling" boolean not null default false,
        "content_hash" varchar(64) not null,
        "status" varchar(16) not null default 'open',
        "missed_count" int not null default 0,
        "first_seen_at" timestamptz not null default now(),
        "last_seen_at" timestamptz not null default now(),
        constraint "job_posting_pkey" primary key ("id")
      );
    `);
    this.addSql(`
      alter table "job_posting" add constraint "job_posting_duplicate_of_id_foreign"
        foreign key ("duplicate_of_id") references "job_posting" ("id") on update cascade on delete set null;
    `);
    this.addSql(`create unique index "job_posting_source_id_source_key_unique" on "job_posting" ("source_id", "source_key");`);
    this.addSql(`create index "job_posting_dedupe_key_index" on "job_posting" ("dedupe_key");`);
    this.addSql(`create index "job_posting_status_closes_at_index" on "job_posting" ("status", "closes_at");`);
    this.addSql(`create index "job_posting_job_family_region_code_company_size_index" on "job_posting" ("job_family", "region_code", "company_size");`);
    this.addSql(`create index "job_posting_tech_stack_gin" on "job_posting" using gin ("tech_stack");`);
    this.addSql(`create index "job_posting_keywords_gin" on "job_posting" using gin ("keywords");`);

    this.addSql(`
      create table "job_feed" (
        "id" uuid not null,
        "session_id" uuid not null,
        "criteria_id" uuid not null,
        "status" varchar(16) not null default 'collecting',
        "total_count" int not null default 0,
        "source_summary" jsonb not null default '[]',
        "generated_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        "last_refreshed_at" timestamptz null,
        constraint "job_feed_pkey" primary key ("id")
      );
    `);
    this.addSql(`
      alter table "job_feed" add constraint "job_feed_session_id_foreign"
        foreign key ("session_id") references "discovery_session" ("id") on update cascade on delete cascade;
    `);
    this.addSql(`
      alter table "job_feed" add constraint "job_feed_criteria_id_foreign"
        foreign key ("criteria_id") references "search_criteria" ("id") on update cascade on delete cascade;
    `);

    this.addSql(`
      create table "job_feed_item" (
        "id" uuid not null,
        "feed_id" uuid not null,
        "posting_id" uuid not null,
        "rank" int not null,
        "score" int not null,
        "score_breakdown" jsonb not null default '{}',
        "reasons" jsonb not null default '[]',
        "duplicate_source_ids" text[] not null default '{}',
        constraint "job_feed_item_pkey" primary key ("id")
      );
    `);
    this.addSql(`
      alter table "job_feed_item" add constraint "job_feed_item_feed_id_foreign"
        foreign key ("feed_id") references "job_feed" ("id") on update cascade on delete cascade;
    `);
    this.addSql(`
      alter table "job_feed_item" add constraint "job_feed_item_posting_id_foreign"
        foreign key ("posting_id") references "job_posting" ("id") on update cascade on delete cascade;
    `);
    this.addSql(`create unique index "job_feed_item_feed_id_posting_id_unique" on "job_feed_item" ("feed_id", "posting_id");`);
    this.addSql(`create unique index "job_feed_item_feed_id_rank_unique" on "job_feed_item" ("feed_id", "rank");`);

    this.addSql(`
      create table "ingestion_run" (
        "id" uuid not null,
        "trigger" varchar(16) not null,
        "source_id" varchar(64) not null,
        "status" varchar(16) not null default 'running',
        "skip_reason" text null,
        "query" jsonb not null default '{}',
        "fetched_count" int not null default 0,
        "upserted_count" int not null default 0,
        "errors" jsonb not null default '[]',
        "started_at" timestamptz not null default now(),
        "finished_at" timestamptz null,
        constraint "ingestion_run_pkey" primary key ("id")
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ingestion_run" cascade;`);
    this.addSql(`drop table if exists "job_feed_item" cascade;`);
    this.addSql(`drop table if exists "job_feed" cascade;`);
    this.addSql(`drop table if exists "job_posting" cascade;`);
    this.addSql(`drop table if exists "search_criteria" cascade;`);
    this.addSql(`drop table if exists "discovery_turn" cascade;`);
    this.addSql(`drop table if exists "discovery_session" cascade;`);
  }
}
