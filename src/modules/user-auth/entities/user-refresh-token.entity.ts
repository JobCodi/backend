import { randomUUID } from "node:crypto";
import { Entity, Index, ManyToOne, PrimaryKey, Property } from "@mikro-orm/core";
import { User } from "./user.entity";

@Entity({ tableName: "user_refresh_token" })
@Index({ name: "user_refresh_token_active_family_idx", properties: ["familyId"], options: { where: "revoked_at is null" } })
export class UserRefreshToken {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => User, { deleteRule: "cascade", nullable: false })
  user: User | null = null;

  @Property({ type: "string", length: 64, unique: true })
  tokenHash = "";

  @Property({ type: "uuid" })
  familyId = "";

  @Property({ type: "datetime" })
  expiresAt: Date = new Date();

  @Property({ type: "datetime", nullable: true })
  revokedAt: Date | null = null;

  @Property({ type: "datetime", nullable: true })
  replacedAt: Date | null = null;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();
}
