import { CriteriaService } from './criteria.service';

describe('CriteriaService - History', () => {
  describe('getHistory', () => {
    it('should return all versions for a session with estimated counts', async () => {
      const sessionId = 'test-session-id';
      const mockVersions = [
        {
          version: 1,
          payload: { roles: ['BACKEND'], techStack: ['Node.js'], experienceYears: 2 },
          createdAt: new Date('2026-08-09T10:00:00Z'),
        },
        {
          version: 2,
          payload: { roles: ['BACKEND', 'FRONTEND'], techStack: ['Node.js'], experienceYears: 2 },
          createdAt: new Date('2026-08-09T15:30:00Z'),
        },
        {
          version: 3,
          payload: { roles: ['BACKEND', 'FRONTEND'], techStack: ['Node.js', 'Next.js'], experienceYears: 3 },
          createdAt: new Date('2026-08-10T10:00:00Z'),
        },
      ];

      const mockRepo = {
        find: jest.fn().mockResolvedValue(mockVersions),
      };

      const mockJobsService = {
        count: jest.fn().mockImplementation((query) => {
          if (query.techStack?.includes('Next.js')) return 15;
          if (query.roles?.length === 2) return 23;
          return 45;
        }),
      };

      const mockContracts = {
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

      const result = await service.getHistory(sessionId);

      expect(result.versions).toHaveLength(3);
      expect(result.versions[0]!.version).toBe(1);
      expect(result.versions[0]!.estimatedCount).toBe(45);
      expect(result.versions[1]!.version).toBe(2);
      expect(result.versions[1]!.estimatedCount).toBe(23);
      expect(result.versions[2]!.version).toBe(3);
      expect(result.versions[2]!.estimatedCount).toBe(15);
    });

    it('should return empty array when no versions exist', async () => {
      const sessionId = 'empty-session';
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

      const result = await service.getHistory(sessionId);

      expect(result.versions).toHaveLength(0);
    });
  });
});
