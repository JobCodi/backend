import { Migration } from "@mikro-orm/migrations";

export class Migration20260807000000 extends Migration {
  async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE IF NOT EXISTS "app_user" (
        "id" UUID NOT NULL,
        "email" VARCHAR(320) NOT NULL,
        "display_name" VARCHAR(80) NOT NULL,
        "password_hash" TEXT NOT NULL,
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
      );
    `);
    this.addSql(`CREATE UNIQUE INDEX "app_user_email_unique" ON "app_user" ("email");`);
  }

  override async down(): Promise<void> {
    this.addSql(`DROP INDEX IF EXISTS "app_user_email_unique";`);
    this.addSql(`DROP TABLE IF EXISTS "app_user";`);
  }
}
