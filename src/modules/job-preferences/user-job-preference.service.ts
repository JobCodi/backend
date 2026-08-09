import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { JobsService } from "../jobs/jobs.service";
import { UserJobPreference } from "./entities/user-job-preference.entity";

export type JobPreferenceRequest = "saved" | "excluded" | "none";

export interface JobPreferenceResponse {
  readonly jobId: string;
  readonly preference: JobPreferenceRequest;
}

@Injectable()
export class UserJobPreferenceService {
  constructor(
    @InjectRepository(UserJobPreference) private readonly preferences: EntityRepository<UserJobPreference>,
    private readonly jobsService: JobsService,
  ) {}

  async setPreference(userId: string, jobId: string, preference: JobPreferenceRequest): Promise<JobPreferenceResponse> {
    const job = await this.jobsService.getEntityOrThrow(jobId);
    const existing = await this.preferences.findOne({ userId, job: job.id });
    const em = this.preferences.getEntityManager();

    if (preference === "none") {
      if (existing !== null) {
        em.remove(existing);
        await em.flush();
      }
      return { jobId: job.id, preference };
    }

    const entity = existing ?? new UserJobPreference();
    entity.userId = userId;
    entity.job = job;
    entity.preference = preference;
    em.persist(entity);
    await em.flush();
    return { jobId: job.id, preference };
  }
}
