import { Migration } from "@mikro-orm/migrations";

export class Migration20260811000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "user_refresh_token" (
      "id" uuid not null,
      "user_id" uuid not null,
      "token_hash" varchar(64) not null default '',
      "family_id" uuid not null,
      "expires_at" timestamptz not null,
      "revoked_at" timestamptz null,
      "replaced_at" timestamptz null,
      "created_at" timestamptz not null,
      constraint "user_refresh_token_pkey" primary key ("id")
    );`);
    this.addSql('alter table "user_refresh_token" add constraint "user_refresh_token_token_hash_unique" unique ("token_hash");');
    this.addSql('alter table "user_refresh_token" add constraint "user_refresh_token_user_id_foreign" foreign key ("user_id") references "app_user" ("id") on update cascade on delete cascade;');
    this.addSql('create index "user_refresh_token_active_family_idx" on "user_refresh_token" ("family_id") where "revoked_at" is null;');
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "user_refresh_token" cascade;');
  }
}
