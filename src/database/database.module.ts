import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { ConfigService } from "@nestjs/config";
import { PostgreSqlDriver } from "@mikro-orm/postgresql";
import type { EnvConfig } from "../config/env.schema";
import { ENTITIES } from "./mikro-orm.config";

@Module({
  imports: [
    MikroOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) => ({
        driver: PostgreSqlDriver,
        clientUrl: config.get("DATABASE_URL", { infer: true }),
        entities: ENTITIES,
        debug: config.get("MIKRO_ORM_DEBUG", { infer: true }),
        allowGlobalContext: false,
      }),
    }),
  ],
})
export class DatabaseModule {}
