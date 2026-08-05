import { randomUUID } from "node:crypto";
import { Entity, PrimaryKey, Property, Unique } from "@mikro-orm/core";

@Entity({ tableName: "admin_user" })
@Unique({ properties: ["email"] })
export class AdminUser {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @Property({ type: "string", length: 320 })
  email!: string;

  @Property({ type: "text" })
  passwordHash!: string;

  @Property({ type: "boolean" })
  isActive = true;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
