import { describe, expect, it } from "vitest";
import { criteriaFromGoalInput, searchCriteriaSchema } from "../../contracts/index.js";

describe("selected crawl sources in criteria", () => {
  it("preserves the user's selected sources from intake through the stored criteria", () => {
    const criteria = criteriaFromGoalInput({
      companySizes: ["MID"],
      jobFamily: "DEV",
      roles: ["BACKEND"],
      experienceLevel: "ENTRY",
      regions: ["SEOUL"],
      employmentTypes: ["FULL_TIME"],
      targetStartAt: null,
      workModes: [],
      workScheduleFlags: [],
      exclusionFlags: [],
      includeStretchJobs: false,
      selectedCrawlSites: ["work24", "saramin", "jobkorea"],
    });

    expect(criteria.selectedCrawlSites).toEqual(["work24", "saramin", "jobkorea"]);
    expect(() => searchCriteriaSchema.parse(criteria)).not.toThrow();
  });
});
