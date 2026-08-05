import { Migration } from "@mikro-orm/migrations";

export class Migration20260805010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table "admin_user" (
        "id" uuid not null,
        "email" varchar(320) not null,
        "password_hash" text not null,
        "is_active" boolean not null default true,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "admin_user_pkey" primary key ("id")
      );
    `);
    this.addSql(`create unique index "admin_user_email_unique" on "admin_user" ("email");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "admin_user" cascade;`);
  }
}
