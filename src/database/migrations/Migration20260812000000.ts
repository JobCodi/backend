import { Migration } from "@mikro-orm/migrations";

export class Migration20260812000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql('alter table "job_posting" add column "experience_requirement_kind" varchar(16) null;');
    this.addSql('alter table "job_posting" add column "max_experience_years" int null;');
    this.addSql('alter table "job_posting" add column "work_modes" text[] not null default \'{}\';');
    this.addSql('alter table "job_posting" add column "work_schedule_flags" text[] not null default \'{}\';');
    this.addSql('alter table "job_posting" add column "exclusion_flags" text[] not null default \'{}\';');
  }

  override async down(): Promise<void> {
    this.addSql('alter table "job_posting" drop column if exists "exclusion_flags";');
    this.addSql('alter table "job_posting" drop column if exists "work_schedule_flags";');
    this.addSql('alter table "job_posting" drop column if exists "work_modes";');
    this.addSql('alter table "job_posting" drop column if exists "max_experience_years";');
    this.addSql('alter table "job_posting" drop column if exists "experience_requirement_kind";');
  }
}
