import { Controller, Get, Param } from '@nestjs/common';
import type { ReportListResponseDto, ReportResponseDto } from './dto/onboarding-draft-response.dto';
import { OnboardingDraftsService } from './onboarding-drafts.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly onboardingDraftsService: OnboardingDraftsService) {}

  @Get()
  listReports(): ReportListResponseDto {
    return this.onboardingDraftsService.listReports();
  }

  @Get(':reportId')
  findReport(@Param('reportId') reportId: string): ReportResponseDto {
    return this.onboardingDraftsService.findReport(reportId);
  }
}
