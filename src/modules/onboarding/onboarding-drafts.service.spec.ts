import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { OnboardingDraftsService } from './onboarding-drafts.service';
import type { UpsertOnboardingDraftDto } from './dto/upsert-onboarding-draft.dto';

function samplePayload(overrides: Partial<UpsertOnboardingDraftDto> = {}): UpsertOnboardingDraftDto {
  return {
    currentStep: 'resume',
    profile: {
      status: '취준생',
      fields: ['기획/전략'],
      tasks: ['서비스 개선'],
      workType: '전체',
      region: '서울',
      salary: '회사 내규 따름',
      timeline: '3개월 이내',
    },
    interview: {
      messages: [{ id: 'm1', role: 'assistant', content: '질문' }],
      personalityTags: ['기획성향'],
    },
    resume: {
      experiences: ['전환율을 12%에서 18%로 개선'],
      skills: ['GA4'],
      strengths: ['#데이터분석'],
      jobKeywords: ['#서비스기획'],
      summary: '데이터 기반 서비스 기획 역량이 있습니다.',
    },
    weights: { fitScore: 30, jobInterest: 25, growth: 20, employability: 15, workLife: 10 },
    recommendations: [
      { jobName: '서비스기획', score: 92, badge: '가장 추천', fitDetail: 90, interestDetail: 88, growthDetail: 85, difficulty: '낮음', expectedPostCount: '1,245개' },
    ],
    ...overrides,
  };
}

describe('OnboardingDraftsService', () => {
  let service: OnboardingDraftsService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ providers: [OnboardingDraftsService] }).compile();
    service = moduleRef.get(OnboardingDraftsService);
  });

  it('creates and reads a draft', () => {
    const created = service.create(samplePayload());
    const found = service.find(created.draftId);

    expect(created.status).toBe('draft');
    expect(found.draftId).toBe(created.draftId);
    expect(found.recommendations[0]?.jobName).toBe('서비스기획');
  });

  it('updates draft progress', () => {
    const created = service.create(samplePayload());
    const updated = service.update(created.draftId, samplePayload({ currentStep: 'report' }));

    expect(updated.currentStep).toBe('report');
    expect(updated.nextRecommendedStep).toBe('report');
  });

  it('completes a draft and returns a report reference', () => {
    const created = service.create(samplePayload());
    const completed = service.complete(created.draftId);

    expect(completed.reportId).toContain('report_');
    expect(completed.topRecommendation.jobName).toBe('서비스기획');
    expect(completed.reportUrl).toContain('/reports/report_');
    const report = service.findReport(completed.reportId);
    expect(report.reportId).toBe(completed.reportId);
    expect(report.topRecommendation.jobName).toBe('서비스기획');
    expect(report.resume.skills).toContain('GA4');
  });

  it('persists completed reports across service instances when a store file is configured', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'jobcodi-drafts-'));
    const previousStorePath = process.env.JOBCODI_DRAFT_STORE_PATH;
    process.env.JOBCODI_DRAFT_STORE_PATH = join(tempDir, 'drafts.json');

    try {
      const firstService = new OnboardingDraftsService();
      const created = firstService.create(samplePayload());
      const completed = firstService.complete(created.draftId);

      const reloadedService = new OnboardingDraftsService();
      const report = reloadedService.findReport(completed.reportId);

      expect(report.reportId).toBe(completed.reportId);
      expect(report.topRecommendation.jobName).toBe('서비스기획');
      expect(report.resume.skills).toContain('GA4');
    } finally {
      if (previousStorePath === undefined) {
        delete process.env.JOBCODI_DRAFT_STORE_PATH;
      } else {
        process.env.JOBCODI_DRAFT_STORE_PATH = previousStorePath;
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('lists only completed reports in latest completion order', () => {
    const incomplete = service.create(samplePayload({ currentStep: 'compare' }));
    const first = service.create(samplePayload({ recommendations: [
      { jobName: '서비스기획', score: 92, badge: '가장 추천', fitDetail: 90, interestDetail: 88, growthDetail: 85, difficulty: '낮음', expectedPostCount: '1,245개' },
    ] }));
    const second = service.create(samplePayload({ recommendations: [
      { jobName: 'CRM 마케팅', score: 88, badge: '전환 가능', fitDetail: 86, interestDetail: 87, growthDetail: 84, difficulty: '보통', expectedPostCount: '856개' },
    ] }));

    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-07-15T00:00:00.000Z'));
    const firstReport = service.complete(first.draftId);
    jest.setSystemTime(new Date('2026-07-15T00:00:01.000Z'));
    const secondReport = service.complete(second.draftId);
    jest.useRealTimers();
    const response = service.listReports();
    const reports = response.reports;

    expect(reports).toHaveLength(2);
    expect(reports[0]?.reportId).toBe(secondReport.reportId);
    expect(reports[1]?.reportId).toBe(firstReport.reportId);
    expect(reports.some((report) => report.draftId === incomplete.draftId)).toBe(false);
    expect(reports[0]?.topRecommendation.jobName).toBe('CRM 마케팅');
  });

  it('does not expose reports for incomplete drafts', () => {
    const created = service.create(samplePayload());
    expect(() => service.findReport(`report_${created.draftId.replace(/^draft_/, '')}`)).toThrow('Report');
  });

  it('returns soft warnings for weak evidence', () => {
    const created = service.create(samplePayload({ resume: { experiences: ['정성적 프로젝트 경험'], skills: ['Notion'], strengths: ['#기획성향'], jobKeywords: ['#서비스기획'], summary: '정성적 경험 중심입니다.' } }));

    expect(created.warnings?.some((warning) => warning.code === 'RESUME_METRIC_WEAK')).toBe(true);
  });
});
