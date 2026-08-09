import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { JobsService } from "../jobs/jobs.service";
import { UserJobPreferenceService } from "../job-preferences/user-job-preference.service";
import { type ApplicationStatus, UserJobApplication } from "./entities/user-job-application.entity";

export interface UpdateApplicationInput {
  status?: ApplicationStatus;
  plannedAt?: Date | null;
  appliedAt?: Date | null;
  note?: string | null;
}

@Injectable()
export class UserJobApplicationService {
  constructor(
    @InjectRepository(UserJobApplication) private readonly applications: EntityRepository<UserJobApplication>,
    private readonly jobsService: JobsService,
    private readonly preferences: UserJobPreferenceService,
  ) {}

  async listForUser(userId: string): Promise<UserJobApplication[]> {
    return this.applications.find({ userId }, { populate: ["job"], orderBy: { status: "asc", plannedAt: "asc", createdAt: "desc" } });
  }

  async listDeadlineReminders(userId: string, now = new Date()): Promise<UserJobApplication[]> {
    const deadline = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    return this.applications.find(
      {
        userId,
        status: { $in: ["reviewing", "planned"] },
        job: { closesAt: { $gt: now, $lte: deadline } },
      },
      { populate: ["job"], orderBy: { job: { closesAt: "asc" }, createdAt: "desc" } },
    );
  }

  async addToBoard(userId: string, jobId: string): Promise<UserJobApplication> {
    const job = await this.jobsService.getEntityOrThrow(jobId);
    const existing = await this.applications.findOne({ userId, job: job.id }, { populate: ["job"] });
    await this.preferences.setPreference(userId, job.id, "saved");
    if (existing !== null) return existing;

    const application = new UserJobApplication();
    application.userId = userId;
    application.job = job;
    const em = this.applications.getEntityManager();
    em.persist(application);
    await em.flush();
    return application;
  }

  async update(userId: string, applicationId: string, input: UpdateApplicationInput): Promise<UserJobApplication> {
    const application = await this.applications.findOne({ id: applicationId, userId }, { populate: ["job"] });
    if (application === null) throw new NotFoundException("지원 관리 항목을 찾을 수 없습니다.");

    if (input.status !== undefined) {
      application.status = input.status;
      if (input.status === "applied" && application.appliedAt === null && input.appliedAt === undefined) {
        application.appliedAt = new Date();
      }
    }
    if (input.plannedAt !== undefined) application.plannedAt = input.plannedAt;
    if (input.appliedAt !== undefined) application.appliedAt = input.appliedAt;
    if (input.note !== undefined) application.note = input.note;

    await this.applications.getEntityManager().flush();
    return application;
  }
}
