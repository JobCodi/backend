import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import type { UpsertOnboardingDraftDto } from '../src/modules/onboarding/dto/upsert-onboarding-draft.dto';
import type { OnboardingDraftResponseDto, CompleteOnboardingDraftResponseDto } from '../src/modules/onboarding/dto/onboarding-draft-response.dto';
import type { OnboardingDraftRecord } from '../src/modules/onboarding/types/onboarding-draft.types';

function samplePayload(): UpsertOnboardingDraftDto {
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
      messages: [{ id: 'm1', role: 'assistant', content: '대표 경험을 알려주세요.' }],
      personalityTags: ['기획성향'],
    },
    resume: {
      experiences: ['가입 전환율을 12%에서 18%로 개선'],
      skills: ['GA4', 'Figma'],
      strengths: ['#데이터분석'],
      jobKeywords: ['#서비스기획'],
      summary: '데이터 기반 서비스 기획 역량이 있습니다.',
    },
    weights: { fitScore: 30, jobInterest: 25, growth: 20, employability: 15, workLife: 10 },
    recommendations: [
      { jobName: '서비스기획', score: 92, badge: '가장 추천', fitDetail: 90, interestDetail: 88, growthDetail: 85, difficulty: '낮음', expectedPostCount: '1,245개' },
    ],
  };
}

describe('Onboarding drafts API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates, reads, updates, and completes an onboarding draft', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/onboarding-drafts')
      .send(samplePayload())
      .expect(201);
    const created = createResponse.body as OnboardingDraftResponseDto;

    expect(created.draftId).toContain('draft_');
    expect(created.status).toBe('draft');

    const readResponse = await request(app.getHttpServer())
      .get(`/api/onboarding-drafts/${created.draftId}`)
      .expect(200);
    const readDraft = readResponse.body as OnboardingDraftRecord;
    expect(readDraft.recommendations[0]?.jobName).toBe('서비스기획');

    const patchPayload = { ...samplePayload(), currentStep: 'report' as const };
    const updateResponse = await request(app.getHttpServer())
      .patch(`/api/onboarding-drafts/${created.draftId}`)
      .send(patchPayload)
      .expect(200);
    const updated = updateResponse.body as OnboardingDraftResponseDto;
    expect(updated.currentStep).toBe('report');

    const completeResponse = await request(app.getHttpServer())
      .post(`/api/onboarding-drafts/${created.draftId}/complete`)
      .expect(201);
    const completed = completeResponse.body as CompleteOnboardingDraftResponseDto;
    expect(completed.topRecommendation.jobName).toBe('서비스기획');
    expect(completed.reportUrl).toContain('/reports/report_');

    const reportResponse = await request(app.getHttpServer())
      .get(`/api/reports/${completed.reportId}`)
      .expect(200);
    expect(reportResponse.body.topRecommendation.jobName).toBe('서비스기획');
    expect(reportResponse.body.resume.skills).toContain('GA4');

    const listResponse = await request(app.getHttpServer())
      .get('/api/reports')
      .expect(200);
    expect(listResponse.body.reports.length).toBeGreaterThanOrEqual(1);
    expect(listResponse.body.reports[0].reportId).toBe(completed.reportId);
    expect(listResponse.body.reports[0].topRecommendation.jobName).toBe('서비스기획');
    expect(listResponse.body.reports[0].resume).toBeUndefined();
  });

  it('returns 404 for missing reports', async () => {
    await request(app.getHttpServer())
      .get('/api/reports/report_missing')
      .expect(404);
  });

  it('rejects invalid profile payloads', async () => {
    const invalidPayload = samplePayload();
    invalidPayload.profile.fields = [];

    await request(app.getHttpServer())
      .post('/api/onboarding-drafts')
      .send(invalidPayload)
      .expect(400);
  });
});
