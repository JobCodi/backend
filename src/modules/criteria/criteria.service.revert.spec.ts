import { CriteriaService } from './criteria.service';

describe('CriteriaService - Revert', () => {
  it('should create a new version based on target version payload', async () => {
    const sessionId = 'test-session-id';
    const targetVersion = 1;
    
    const mockVersions = [
      {
        version: 1,
        payload: { roles: ['BACKEND'], techStack: ['Node.js'], experienceYears: 2 },
        sources: { roles: { origin: 'ai' }, techStack: { origin: 'ai' } },
        rationale: 'Initial criteria',
        createdAt: new Date('2026-08-09T10:00:00Z'),
      },
      {
        version: 2,
        payload: { roles: ['BACKEND', 'FRONTEND'], techStack: ['Node.js'], experienceYears: 2 },
        sources: { roles: { origin: 'ai' }, techStack: { origin: 'ai' } },
        rationale: 'Initial criteria',
        createdAt: new Date('2026-08-09T15:30:00Z'),
      },
      {
        version: 3,
        payload: { roles: ['BACKEND', 'FRONTEND'], techStack: ['Node.js', 'Next.js'], experienceYears: 3 },
        sources: { roles: { origin: 'ai' }, techStack: { origin: 'ai' }, experienceYears: { origin: 'manual' } },
        rationale: 'Initial criteria',
        createdAt: new Date('2026-08-10T10:00:00Z'),
      },
    ];

    const mockRepo = {
      find: jest.fn().mockResolvedValue(mockVersions),
      findOne: jest.fn().mockResolvedValue({ id: sessionId, status: 'criteria_ready' }),
      getEntityManager: jest.fn().mockReturnValue({
        persist: jest.fn(),
        flush: jest.fn(),
      }),
    };

    const mockJobsService = {
      count: jest.fn().mockResolvedValue(23),
    };

    const mockContracts = {
      searchCriteriaSchema: { parse: jest.fn((criteria) => criteria) },
      queryFromCriteria: jest.fn((criteria) => ({
        techStack: criteria.techStack,
        roles: criteria.roles,
      })),
    };

    const service = new CriteriaService(
      mockRepo as any,
      mockContracts as any,
      {} as any,
      mockJobsService as any,
      {} as any,
      {} as any
    );

    const result = await service.revert(sessionId, targetVersion);

    expect(result.version).toBe(4); // 3 + 1
    expect(result.revertedFrom).toBe(3);
    expect(result.revertedTo).toBe(1);
    expect(result.estimatedCount).toBe(23);
    expect(result.payload).toEqual(mockVersions[0]?.payload);
  });

  it('should throw error when target version does not exist', async () => {
    const sessionId = 'test-session-id';
    const targetVersion = 99;
    
    const mockRepo = {
      find: jest.fn().mockResolvedValue([]),
    };

    const service = new CriteriaService(
      mockRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(service.revert(sessionId, targetVersion)).rejects.toThrow();
  });
});
