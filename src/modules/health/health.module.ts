import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobPosting } from "../jobs/entities/job-posting.entity";
import { HealthController } from "./health.controller";

@Module({
  imports: [MikroOrmModule.forFeature([JobPosting])],
  controllers: [HealthController],
})
export class HealthModule {}
