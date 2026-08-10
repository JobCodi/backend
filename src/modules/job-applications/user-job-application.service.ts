import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import { UniqueConstraintViolationException, type EntityRepository } from "@mikro-orm/core";
import { JobsService } from "../jobs/jobs.service";
import { UserJobPreferenceService } from "../job-preferences/user-job-preference.service";
import type {
  ApplicationJobResponseDto,
  ApplicationReminderResponseDto,
  ApplicationResponseDto,
} from "./dto/application-response.dto";
import { type ApplicationStatus, UserJobApplication } from "./entities/user-job-application.entity";

export interface UpdateApplicationInput {
  status?: ApplicationStatus;
  plannedAt?: Date | null;
  appliedAt?: Date | null;
  note?: string | null;
}

const APPLICATION_USER_JOB_UNIQUE_CONSTRAINT = "user_job_application_user_id_job_id_unique";

@Injectable()
export class UserJobApplicationService {
  constructor(
    @InjectRepository(UserJobApplication) private readonly applications: EntityRepository<UserJobApplication>,
    private readonly jobsService: JobsService,
    private readonly preferences: UserJobPreferenceService,
  ) {}

  async listForUser(userId: string): Promise<ApplicationResponseDto[]> {
    const applications = await this.applications.find(
      { userId },
      { populate: ["job"], orderBy: { status: "asc", plannedAt: "asc", createdAt: "desc" } },
    );
    return applications.map((application) => this.toResponseDto(application));
  }

  async listDeadlineReminders(userId: string, now = new Date()): Promise<ApplicationReminderResponseDto[]> {
    const deadline = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const applications = await this.applications.find(
      {
        userId,
        status: { $in: ["reviewing", "planned"] },
        job: { closesAt: { $gt: now, $lte: deadline } },
      },
      { populate: ["job"], orderBy: { job: { closesAt: "asc" }, createdAt: "desc" } },
    );
    return applications.map((application) => this.toReminderResponseDto(application));
  }

  async addToBoard(userId: string, jobId: string): Promise<ApplicationResponseDto> {
    const job = await this.jobsService.getEntityOrThrow(jobId);
    const em = this.applications.getEntityManager();
    try {
      return await em.transactional(async (transaction) => {
        const existing = await transaction.findOne(UserJobApplication, { userId, job: job.id }, { populate: ["job"] });
        await this.preferences.setPreference(userId, job.id, "saved", transaction);
        if (existing !== null) return this.toResponseDto(existing);

        const application = new UserJobApplication();
        application.userId = userId;
        application.job = job;
        transaction.persist(application);
        await transaction.flush();
        return this.toResponseDto(application);
      });
    } catch (error: unknown) {
      if (!this.isApplicationUserJobUniqueViolation(error)) throw error;

      const existing = await this.applications.findOne({ userId, job: job.id }, { populate: ["job"] });
      if (existing === null) throw error;
      return this.toResponseDto(existing);
    }
  }

  async update(userId: string, applicationId: string, input: UpdateApplicationInput): Promise<ApplicationResponseDto> {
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
    return this.toResponseDto(application);
  }

  private toResponseDto(application: UserJobApplication): ApplicationResponseDto {
    return {
      id: application.id,
      status: application.status,
      plannedAt: application.plannedAt?.toISOString() ?? null,
      appliedAt: application.appliedAt?.toISOString() ?? null,
      note: application.note,
      createdAt: application.createdAt.toISOString(),
      updatedAt: application.updatedAt.toISOString(),
      job: this.toJobResponseDto(application),
    };
  }

  private isApplicationUserJobUniqueViolation(error: unknown): boolean {
    if (!(error instanceof UniqueConstraintViolationException)) return false;
    const databaseError: object = error;
    return "constraint" in databaseError
      && databaseError.constraint === APPLICATION_USER_JOB_UNIQUE_CONSTRAINT;
  }

  private toReminderResponseDto(application: UserJobApplication): ApplicationReminderResponseDto {
    const job = application.job;
    if (job === null || job.closesAt === null) {
      throw new Error("마감 알림 응답에 필요한 공고 정보가 없습니다.");
    }
    return {
      id: application.id,
      status: application.status,
      closesAt: job.closesAt.toISOString(),
      job: this.toJobResponseDto(application),
    };
  }

  private toJobResponseDto(application: UserJobApplication): ApplicationJobResponseDto {
    const job = application.job;
    if (job === null) throw new Error("지원 관리 응답에 필요한 공고 정보가 없습니다.");
    return {
      id: job.id,
      title: job.title,
      companyName: job.companyName,
      url: job.url,
      closesAt: job.closesAt?.toISOString() ?? null,
      isRolling: job.isRolling,
    };
  }
}
