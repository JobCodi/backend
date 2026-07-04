import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import type { OnboardingStep } from '../types/onboarding-draft.types';

export const onboardingSteps: OnboardingStep[] = ['landing', 'basic', 'interview', 'resume', 'analysis', 'weights', 'compare', 'report'];
const chatRoles = ['assistant', 'user'] as const;
const difficulties = ['낮음', '보통', '높음'] as const;
const applicationStatuses = ['saved', 'planned', 'applied'] as const;
const locales = ['ko-KR'] as const;

export class BasicInfoDto {
  @IsString()
  status!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  fields!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  tasks!: string[];

  @IsString()
  workType!: string;

  @IsString()
  region!: string;

  @IsString()
  salary!: string;

  @IsString()
  timeline!: string;
}

export class ChatMessageDto {
  @IsString()
  id!: string;

  @IsIn(chatRoles)
  role!: 'assistant' | 'user';

  @IsString()
  content!: string;

  @IsOptional()
  @IsString()
  createdAt?: string;
}

export class ResumeSourceDto {
  @IsOptional()
  @IsString()
  fileName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  textLength?: number;

  @IsOptional()
  @IsString()
  uploadedAssetId?: string;
}

export class ParsedResumeDto {
  @IsArray()
  @IsString({ each: true })
  experiences!: string[];

  @IsArray()
  @IsString({ each: true })
  skills!: string[];

  @IsArray()
  @IsString({ each: true })
  strengths!: string[];

  @IsArray()
  @IsString({ each: true })
  jobKeywords!: string[];

  @IsString()
  summary!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ResumeSourceDto)
  source?: ResumeSourceDto;
}

export class WeightsDto {
  @IsInt()
  @Min(0)
  @Max(100)
  fitScore!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  jobInterest!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  growth!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  employability!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  workLife!: number;
}

export class JobMatchDto {
  @IsString()
  jobName!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  score!: number;

  @IsString()
  badge!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  fitDetail!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  interestDetail!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  growthDetail!: number;

  @IsIn(difficulties)
  difficulty!: '낮음' | '보통' | '높음';

  @IsString()
  expectedPostCount!: string;
}

export class ApplicationLeadStatusDto {
  @IsString()
  leadId!: string;

  @IsIn(applicationStatuses)
  status!: 'saved' | 'planned' | 'applied';

  @IsString()
  updatedAt!: string;
}

export class ReportStateDto {
  @IsOptional()
  @IsString()
  savedReportId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  completedActions?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ApplicationLeadStatusDto)
  applicationStatuses?: ApplicationLeadStatusDto[];
}

export class ClientMetaDto {
  @IsOptional()
  @IsString()
  appVersion?: string;

  @IsOptional()
  @IsIn(locales)
  locale?: 'ko-KR';

  @IsOptional()
  @IsString()
  timezone?: string;
}

export class InterviewDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  messages!: ChatMessageDto[];

  @IsArray()
  @IsString({ each: true })
  personalityTags!: string[];
}

export class UpsertOnboardingDraftDto {
  @IsIn(onboardingSteps)
  currentStep!: OnboardingStep;

  @ValidateNested()
  @Type(() => BasicInfoDto)
  profile!: BasicInfoDto;

  @ValidateNested()
  @Type(() => InterviewDto)
  interview!: InterviewDto;

  @ValidateNested()
  @Type(() => ParsedResumeDto)
  resume!: ParsedResumeDto;

  @ValidateNested()
  @Type(() => WeightsDto)
  weights!: WeightsDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobMatchDto)
  recommendations!: JobMatchDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => ReportStateDto)
  reportState?: ReportStateDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ClientMetaDto)
  clientMeta?: ClientMetaDto;
}
