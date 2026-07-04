import { Controller, Get, Param } from '@nestjs/common';
import type { ReportResponseDto } from './dto/onboarding-draft-response.dto';
import { OnboardingDraftsService } from './onboarding-drafts.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly onboardingDraftsService: OnboardingDraftsService) {}

  @Get(':reportId')
  findReport(@Param('reportId') reportId: string): ReportResponseDto {
    return this.onboardingDraftsService.findReport(reportId);
  }
}
