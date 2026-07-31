import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobPosting } from "./entities/job-posting.entity";
import { JobsService } from "./jobs.service";
import { JobsController } from "./jobs.controller";
import { JobQueryAdapter } from "./job-query.adapter";
import { JOB_QUERY_PORT } from "./jobs.tokens";

@Module({
  imports: [MikroOrmModule.forFeature([JobPosting])],
  controllers: [JobsController],
  providers: [JobsService, { provide: JOB_QUERY_PORT, useClass: JobQueryAdapter }],
  exports: [JobsService, JOB_QUERY_PORT],
})
export class JobsModule {}
