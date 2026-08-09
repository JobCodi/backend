import { Migration } from "@mikro-orm/migrations";

export class Migration20260809000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "user_job_preference" (
      "id" uuid not null,
      "user_id" uuid not null,
      "job_id" uuid not null,
      "preference" varchar(8) not null,
      "created_at" timestamptz not null,
      "updated_at" timestamptz not null,
      constraint "user_job_preference_pkey" primary key ("id"),
      constraint "user_job_preference_user_id_job_id_unique" unique ("user_id", "job_id"),
      constraint "user_job_preference_job_id_foreign" foreign key ("job_id") references "job_posting" ("id") on delete cascade
    );`);
    this.addSql('create index "user_job_preference_user_id_preference_index" on "user_job_preference" ("user_id", "preference");');
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "user_job_preference" cascade;');
  }
}
