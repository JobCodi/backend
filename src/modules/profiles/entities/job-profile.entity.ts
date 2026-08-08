import { randomUUID } from "node:crypto";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/core";
import { User } from "../../user-auth/entities/user.entity";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";

/** User-owned pointer to the one feed profile shown after authentication. */
@Entity({ tableName: "job_profile" })
@Unique({ properties: ["user"] })
export class JobProfile {
  @PrimaryKey({ type: "uuid" })
  id: string = randomUUID();

  @ManyToOne(() => User)
  user!: User;

  @ManyToOne(() => DiscoverySession)
  session!: DiscoverySession;

  @Property({ type: "datetime" })
  createdAt: Date = new Date();

  @Property({ type: "datetime", onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
