import type { ApplicationStatus } from "../entities/user-job-application.entity";

export interface ApplicationJobResponseDto {
  readonly id: string;
  readonly title: string;
  readonly companyName: string;
  readonly url: string;
  readonly closesAt: string | null;
  readonly isRolling: boolean;
}

export interface ApplicationResponseDto {
  readonly id: string;
  readonly status: ApplicationStatus;
  readonly plannedAt: string | null;
  readonly appliedAt: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly job: ApplicationJobResponseDto;
}

export interface ApplicationReminderResponseDto {
  readonly id: string;
  readonly status: ApplicationStatus;
  readonly closesAt: string;
  readonly job: ApplicationJobResponseDto;
}
