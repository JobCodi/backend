import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { CompleteOnboardingDraftResponseDto, OnboardingDraftResponseDto, ReportListResponseDto, ReportResponseDto, ReportSummaryDto, WarningDto } from './dto/onboarding-draft-response.dto';
import { UpsertOnboardingDraftDto } from './dto/upsert-onboarding-draft.dto';
import type { OnboardingDraftRecord, OnboardingStep } from './types/onboarding-draft.types';

const DEFAULT_USER_ID = 'anonymous-mvp-user';
const DEFAULT_DRAFT_STORE_PATH = 'data/onboarding-drafts.json';
const nextStepOrder: Exclude<OnboardingStep, 'landing'>[] = ['basic', 'interview', 'resume', 'analysis', 'weights', 'compare', 'report'];

interface DraftStoreFile {
  version: 1;
  drafts: OnboardingDraftRecord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDraftStoreFile(value: unknown): value is DraftStoreFile {
  return isRecord(value) && value.version === 1 && Array.isArray(value.drafts);
}

function isOnboardingDraftRecord(value: unknown): value is OnboardingDraftRecord {
  return isRecord(value)
    && typeof value.draftId === 'string'
    && typeof value.userId === 'string'
    && typeof value.status === 'string'
    && typeof value.savedAt === 'string'
    && typeof value.createdAt === 'string'
    && Array.isArray(value.recommendations)
    && isRecord(value.resume);
}

@Injectable()
export class OnboardingDraftsService {
  private readonly drafts = new Map<string, OnboardingDraftRecord>();
  private readonly storePath = this.resolveStorePath();

  constructor() {
    this.loadDrafts();
  }

  create(payload: UpsertOnboardingDraftDto): OnboardingDraftResponseDto {
    const now = new Date().toISOString();
    const draftId = `draft_${randomUUID()}`;
    const record: OnboardingDraftRecord = {
      ...payload,
      draftId,
      userId: DEFAULT_USER_ID,
      status: 'draft',
      savedAt: now,
      createdAt: now,
    };
    this.drafts.set(draftId, record);
    this.persistDrafts();
    return this.toResponse(record);
  }

  find(draftId: string): OnboardingDraftRecord {
    const draft = this.drafts.get(draftId);
    if (!draft) {
      throw new NotFoundException(`Onboarding draft ${draftId} was not found.`);
    }
    return draft;
  }

  update(draftId: string, payload: UpsertOnboardingDraftDto): OnboardingDraftResponseDto {
    const current = this.find(draftId);
    const next: OnboardingDraftRecord = {
      ...current,
      ...payload,
      draftId: current.draftId,
      userId: current.userId,
      status: current.status === 'completed' ? 'completed' : 'draft',
      createdAt: current.createdAt,
      completedAt: current.completedAt,
      savedAt: new Date().toISOString(),
    };
    this.drafts.set(draftId, next);
    this.persistDrafts();
    return this.toResponse(next);
  }

  complete(draftId: string): CompleteOnboardingDraftResponseDto {
    const current = this.find(draftId);
    const topRecommendation = current.recommendations[0];
    if (!topRecommendation) {
      throw new NotFoundException(`Onboarding draft ${draftId} has no recommendation to complete.`);
    }
    const completedAt = new Date().toISOString();
    const completed: OnboardingDraftRecord = {
      ...current,
      currentStep: 'report',
      status: 'completed',
      savedAt: completedAt,
      completedAt,
    };
    this.drafts.set(draftId, completed);
    this.persistDrafts();
    const reportId = this.reportIdForDraft(draftId);
    return {
      draftId,
      reportId,
      completedAt,
      topRecommendation,
      reportUrl: `/reports/${reportId}`,
    };
  }

  findReport(reportId: string): ReportResponseDto {
    const draftId = this.draftIdForReport(reportId);
    const record = this.find(draftId);
    const topRecommendation = record.recommendations[0];
    if (record.status !== 'completed' || !record.completedAt || !topRecommendation) {
      throw new NotFoundException(`Report ${reportId} was not found.`);
    }
    return {
      reportId,
      draftId,
      userId: record.userId,
      completedAt: record.completedAt,
      topRecommendation,
      recommendations: record.recommendations,
      resume: record.resume,
      ...(record.reportState ? { reportState: record.reportState } : {}),
    };
  }

  listReports(): ReportListResponseDto {
    const reports = [...this.drafts.values()]
      .flatMap((record): ReportSummaryDto[] => {
        const topRecommendation = record.recommendations[0];
        if (record.status !== 'completed' || !record.completedAt || !topRecommendation) {
          return [];
        }
        return [{
          reportId: this.reportIdForDraft(record.draftId),
          draftId: record.draftId,
          userId: record.userId,
          completedAt: record.completedAt,
          topRecommendation,
        }];
      })
      .sort((left, right) => {
        const completedDiff = right.completedAt.localeCompare(left.completedAt);
        if (completedDiff !== 0) return completedDiff;
        return right.draftId.localeCompare(left.draftId);
      });
    return { reports };
  }

  private reportIdForDraft(draftId: string): string {
    return `report_${draftId.replace(/^draft_/, '')}`;
  }

  private resolveStorePath(): string | undefined {
    const configuredPath = process.env.JOBCODI_DRAFT_STORE_PATH?.trim();
    if (configuredPath) {
      return resolve(configuredPath);
    }
    if (process.env.NODE_ENV === 'test') {
      return undefined;
    }
    return resolve(process.cwd(), DEFAULT_DRAFT_STORE_PATH);
  }

  private loadDrafts(): void {
    if (!this.storePath || !existsSync(this.storePath)) {
      return;
    }
    const rawContent = readFileSync(this.storePath, 'utf-8');
    const parsed = JSON.parse(rawContent) as unknown;
    if (!isDraftStoreFile(parsed)) {
      return;
    }
    for (const draft of parsed.drafts) {
      if (isOnboardingDraftRecord(draft)) {
        this.drafts.set(draft.draftId, draft);
      }
    }
  }

  private persistDrafts(): void {
    if (!this.storePath) {
      return;
    }
    mkdirSync(dirname(this.storePath), { recursive: true });
    const payload: DraftStoreFile = {
      version: 1,
      drafts: [...this.drafts.values()],
    };
    writeFileSync(this.storePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
  }

  private draftIdForReport(reportId: string): string {
    if (!reportId.startsWith('report_')) {
      throw new NotFoundException(`Report ${reportId} was not found.`);
    }
    return `draft_${reportId.replace(/^report_/, '')}`;
  }

  private toResponse(record: OnboardingDraftRecord): OnboardingDraftResponseDto {
    const warnings = this.createWarnings(record);
    return {
      draftId: record.draftId,
      userId: record.userId,
      currentStep: record.currentStep,
      status: record.status,
      savedAt: record.savedAt,
      nextRecommendedStep: this.nextRecommendedStep(record.currentStep),
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  private nextRecommendedStep(currentStep: OnboardingStep): Exclude<OnboardingStep, 'landing'> {
    if (currentStep === 'landing') return 'basic';
    const index = nextStepOrder.indexOf(currentStep);
    return nextStepOrder[Math.min(index + 1, nextStepOrder.length - 1)] ?? 'report';
  }

  private createWarnings(record: OnboardingDraftRecord): WarningDto[] {
    const warnings: WarningDto[] = [];
    const hasMetric = record.resume.experiences.some((item) => /\d|%|개선|증가|감소|달성/.test(item));
    const weightSum = Object.values(record.weights).reduce((sum, value) => sum + value, 0);
    if (!hasMetric) {
      warnings.push({ code: 'RESUME_METRIC_WEAK', message: 'Resume experiences do not include a metric-bearing line.', field: 'resume.experiences' });
    }
    if (weightSum !== 100) {
      warnings.push({ code: 'WEIGHT_SUM_NOT_100', message: 'Recommendation weights do not sum to 100.', field: 'weights' });
    }
    if (record.currentStep !== 'basic' && record.currentStep !== 'landing' && record.interview.messages.length === 0) {
      warnings.push({ code: 'INTERVIEW_CONTEXT_EMPTY', message: 'Interview context is empty for a later onboarding step.', field: 'interview.messages' });
    }
    return warnings;
  }
}
