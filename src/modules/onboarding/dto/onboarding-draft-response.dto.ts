import type { DraftStatus, JobMatch, OnboardingStep } from '../types/onboarding-draft.types';

export interface WarningDto {
  code: string;
  message: string;
  field?: string;
}

export interface OnboardingDraftResponseDto {
  draftId: string;
  userId: string;
  currentStep: OnboardingStep;
  status: DraftStatus;
  savedAt: string;
  nextRecommendedStep: Exclude<OnboardingStep, 'landing'>;
  warnings?: WarningDto[];
}

export interface CompleteOnboardingDraftResponseDto {
  draftId: string;
  reportId: string;
  completedAt: string;
  topRecommendation: JobMatch;
  reportUrl: string;
}
