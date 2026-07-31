import { ConfigModule } from "@nestjs/config";
import { validateEnv } from "./env.schema";

/** `.env.example` is the contract; `ConfigModule` validates process.env against it at bootstrap. */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  validate: validateEnv,
});
