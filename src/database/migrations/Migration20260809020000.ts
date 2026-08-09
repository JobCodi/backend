import { Migration } from "@mikro-orm/migrations";

export class Migration20260809020000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "daily_feed_summary" (
      "id" uuid not null,
      "user_id" uuid not null,
      "session_id" uuid not null,
      "refresh_date" varchar(10) not null,
      "new_count" int not null,
      "closing_soon_count" int not null,
      "removed_count" int not null,
      "generated_at" timestamptz not null,
      constraint "daily_feed_summary_pkey" primary key ("id"),
      constraint "daily_feed_summary_user_id_session_id_refresh_date_unique" unique ("user_id", "session_id", "refresh_date")
    );`);
    this.addSql('create index "daily_feed_summary_user_id_generated_at_index" on "daily_feed_summary" ("user_id", "generated_at");');
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "daily_feed_summary" cascade;');
  }
}
