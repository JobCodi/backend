import { JobsService } from "../jobs.service";
import { JobPosting } from "../entities/job-posting.entity";

const query = {
  roles: [],
  companySizes: [],
  regions: [],
  employmentTypes: [],
  techStack: [],
  keywords: [],
  excludeKeywords: [],
  selectedCrawlSites: ["jobkorea"],
};

describe("JobsService source filtering", () => {
  it("counts only the sources selected by the user", async () => {
    const repo = { count: jest.fn().mockResolvedValue(0) };
    const service = new JobsService(repo as never);

    await service.count(query);

    expect(repo.count).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([expect.objectContaining({ sourceId: { $in: ["jobkorea"] } })]),
      }),
    );
  });

  it("레거시 저장값을 정규화해 DTO로 노출한다", () => {
    const repo = { count: jest.fn() };
    const service = new JobsService(repo as never);
    const entity = Object.assign(new JobPosting(), {
      id: "11111111-1111-1111-1111-111111111111",
      sourceId: "source",
      sourceKey: "key",
      dedupeKey: "dedupe",
      title: "백엔드 개발자",
      companyName: "JobCodi",
      companyNameRaw: "JobCodi",
      url: "https://example.com/jobs/1",
      contentHash: "hash",
      employmentType: "INTERN",
      experienceLevels: ["INTERN", "JUNIOR"],
      experienceRequirementKind: null,
      minExperienceYears: 1,
      maxExperienceYears: 3,
      workModes: ["HYBRID"],
      workScheduleFlags: ["FLEXIBLE"],
      exclusionFlags: ["DISPATCH"],
    });

    expect(service.toDto(entity)).toMatchObject({
      employmentType: "EXPERIENCE_INTERN",
      experienceLevels: ["ENTRY", "YEAR_1"],
      experienceRequirementKind: "UNSPECIFIED",
      minExperienceYears: 1,
      maxExperienceYears: 3,
      workModes: ["HYBRID"],
      workScheduleFlags: ["FLEXIBLE"],
      exclusionFlags: ["DISPATCH"],
    });

    entity.employmentType = "TEMP";
    expect(service.toDto(entity).employmentType).toBe("CONTRACT");
  });

  it("배열 저장값이 계약 열거형인지 검증한다", () => {
    const repo = { count: jest.fn() };
    const service = new JobsService(repo as never);
    const entity = Object.assign(new JobPosting(), {
      experienceLevels: ["ENTRY", "UNSUPPORTED"],
    });

    expect(() => service.toDto(entity)).toThrow("experienceLevels has an unsupported value.");
  });
});
