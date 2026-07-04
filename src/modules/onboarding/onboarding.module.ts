import { Module } from '@nestjs/common';
import { OnboardingDraftsController } from './onboarding-drafts.controller';
import { ReportsController } from './reports.controller';
import { OnboardingDraftsService } from './onboarding-drafts.service';

@Module({
  controllers: [OnboardingDraftsController, ReportsController],
  providers: [OnboardingDraftsService],
})
export class OnboardingModule {}
