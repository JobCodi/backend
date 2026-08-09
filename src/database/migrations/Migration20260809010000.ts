import { Migration } from "@mikro-orm/migrations";

export class Migration20260809010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "user_job_application" (
      "id" uuid not null,
      "user_id" uuid not null,
      "job_id" uuid not null,
      "status" varchar(16) not null,
      "planned_at" timestamptz null,
      "applied_at" timestamptz null,
      "note" text null,
      "created_at" timestamptz not null,
      "updated_at" timestamptz not null,
      constraint "user_job_application_pkey" primary key ("id"),
      constraint "user_job_application_user_id_job_id_unique" unique ("user_id", "job_id"),
      constraint "user_job_application_job_id_foreign" foreign key ("job_id") references "job_posting" ("id") on delete cascade
    );`);
    this.addSql('create index "user_job_application_user_id_status_index" on "user_job_application" ("user_id", "status");');
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "user_job_application" cascade;');
  }
}
