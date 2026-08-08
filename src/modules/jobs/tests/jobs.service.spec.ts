import { JobsService } from "../jobs.service";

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
});
