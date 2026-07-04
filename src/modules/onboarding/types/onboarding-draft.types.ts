export type OnboardingStep = 'landing' | 'basic' | 'interview' | 'resume' | 'analysis' | 'weights' | 'compare' | 'report';
export type DraftStatus = 'draft' | 'completed' | 'archived';
export type ChatRole = 'assistant' | 'user';
export type ApplicationStatus = 'saved' | 'planned' | 'applied';
export type JobDifficulty = '낮음' | '보통' | '높음';

export interface BasicInfo {
  status: string;
  fields: string[];
  tasks: string[];
  workType: string;
  region: string;
  salary: string;
  timeline: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt?: string;
}

export interface ParsedResume {
  experiences: string[];
  skills: string[];
  strengths: string[];
  jobKeywords: string[];
  summary: string;
  source?: {
    fileName?: string;
    textLength?: number;
    uploadedAssetId?: string;
  };
}

export interface Weights {
  fitScore: number;
  jobInterest: number;
  growth: number;
  employability: number;
  workLife: number;
}

export interface JobMatch {
  jobName: string;
  score: number;
  badge: string;
  fitDetail: number;
  interestDetail: number;
  growthDetail: number;
  difficulty: JobDifficulty;
  expectedPostCount: string;
}

export interface ApplicationLeadStatus {
  leadId: string;
  status: ApplicationStatus;
  updatedAt: string;
}

export interface ReportState {
  savedReportId?: string;
  completedActions?: string[];
  applicationStatuses?: ApplicationLeadStatus[];
}

export interface ClientMeta {
  appVersion?: string;
  locale?: 'ko-KR';
  timezone?: string;
}

export interface OnboardingDraftPayload {
  currentStep: OnboardingStep;
  profile: BasicInfo;
  interview: {
    messages: ChatMessage[];
    personalityTags: string[];
  };
  resume: ParsedResume;
  weights: Weights;
  recommendations: JobMatch[];
  reportState?: ReportState;
  clientMeta?: ClientMeta;
}

export interface OnboardingDraftRecord extends OnboardingDraftPayload {
  draftId: string;
  userId: string;
  status: DraftStatus;
  savedAt: string;
  createdAt: string;
  completedAt?: string;
}
