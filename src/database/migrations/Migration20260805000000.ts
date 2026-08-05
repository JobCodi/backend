import { Migration } from "@mikro-orm/migrations";

export class Migration20260805000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table "crawl_site" (
        "id" uuid not null,
        "source_id" varchar(64) not null,
        "display_name" text not null,
        "plugin_id" varchar(64) not null,
        "plugin_config" jsonb not null default '{}',
        "terms_url" text not null,
        "status" varchar(32) not null default 'draft',
        "min_interval_ms" int not null default 2000,
        "approved_at" timestamptz null,
        "approved_by" varchar(128) null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "crawl_site_pkey" primary key ("id"),
        constraint "crawl_site_status_check" check ("status" in ('draft', 'pending_review', 'active', 'suspended')),
        constraint "crawl_site_min_interval_check" check ("min_interval_ms" >= 2000)
      );
    `);
    this.addSql(`create unique index "crawl_site_source_id_unique" on "crawl_site" ("source_id");`);
    this.addSql(`
      create table "crawl_site_entry_url" (
        "id" uuid not null,
        "site_id" uuid not null,
        "url" text not null,
        "hostname" varchar(255) not null,
        "enabled" boolean not null default true,
        "last_crawled_at" timestamptz null,
        "etag" text null,
        "last_modified" text null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "crawl_site_entry_url_pkey" primary key ("id")
      );
    `);
    this.addSql(`alter table "crawl_site_entry_url" add constraint "crawl_site_entry_url_site_id_foreign" foreign key ("site_id") references "crawl_site" ("id") on update cascade on delete cascade;`);
    this.addSql(`create unique index "crawl_site_entry_url_site_id_url_unique" on "crawl_site_entry_url" ("site_id", "url");`);
    this.addSql(`create index "crawl_site_entry_url_hostname_index" on "crawl_site_entry_url" ("hostname");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "crawl_site_entry_url" cascade;`);
    this.addSql(`drop table if exists "crawl_site" cascade;`);
  }
}
