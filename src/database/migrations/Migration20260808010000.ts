import { Migration } from "@mikro-orm/migrations";

export class Migration20260808010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "discovery_session" add column "owner_user_id" uuid null;`);
    this.addSql(`create index "discovery_session_owner_user_id_index" on "discovery_session" ("owner_user_id");`);
    this.addSql(`
      create table "job_profile" (
        "id" uuid not null,
        "user_id" uuid not null,
        "session_id" uuid not null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "job_profile_pkey" primary key ("id"),
        constraint "job_profile_user_id_foreign" foreign key ("user_id") references "app_user" ("id") on update cascade on delete cascade,
        constraint "job_profile_session_id_foreign" foreign key ("session_id") references "discovery_session" ("id") on update cascade on delete restrict
      );
    `);
    this.addSql(`create unique index "job_profile_user_id_unique" on "job_profile" ("user_id");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "job_profile" cascade;`);
    this.addSql(`drop index if exists "discovery_session_owner_user_id_index";`);
    this.addSql(`alter table "discovery_session" drop column if exists "owner_user_id";`);
  }
}
