import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { CompleteOnboardingDraftResponseDto, OnboardingDraftResponseDto } from './dto/onboarding-draft-response.dto';
import { UpsertOnboardingDraftDto } from './dto/upsert-onboarding-draft.dto';
import { OnboardingDraftsService } from './onboarding-drafts.service';
import type { OnboardingDraftRecord } from './types/onboarding-draft.types';

@Controller('onboarding-drafts')
export class OnboardingDraftsController {
  constructor(private readonly onboardingDraftsService: OnboardingDraftsService) {}

  @Post()
  create(@Body() body: UpsertOnboardingDraftDto): OnboardingDraftResponseDto {
    return this.onboardingDraftsService.create(body);
  }

  @Get(':draftId')
  find(@Param('draftId') draftId: string): OnboardingDraftRecord {
    return this.onboardingDraftsService.find(draftId);
  }

  @Patch(':draftId')
  update(@Param('draftId') draftId: string, @Body() body: UpsertOnboardingDraftDto): OnboardingDraftResponseDto {
    return this.onboardingDraftsService.update(draftId, body);
  }

  @Post(':draftId/complete')
  complete(@Param('draftId') draftId: string): CompleteOnboardingDraftResponseDto {
    return this.onboardingDraftsService.complete(draftId);
  }
}
