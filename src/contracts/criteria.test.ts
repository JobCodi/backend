import { describe, expect, it } from "vitest";
import { criteriaFromGoalInput, DEFAULT_WEIGHTS, mergeCriteriaPatch, searchCriteriaSchema } from "./criteria.js";
import type { GoalInput } from "./criteria.js";

const goalInput: GoalInput = {
  companySizes: ["MID"],
  jobFamily: "DEV",
  roles: [],
  experienceLevel: "ENTRY",
  regions: ["SEOUL"],
  employmentTypes: ["FULL_TIME"],
  targetStartAt: null,
  workModes: [],
  workScheduleFlags: [],
  exclusionFlags: [],
  includeStretchJobs: false,
};

describe("criteriaFromGoalInput", () => {
  it("fills roles from the job family when the form left roles empty", () => {
    const criteria = criteriaFromGoalInput(goalInput);
    expect(criteria.roles.length).toBeGreaterThan(0);
    expect(criteria.weights).toEqual(DEFAULT_WEIGHTS);
    expect(criteria.workModes).toEqual([]);
    expect(criteria.workScheduleFlags).toEqual([]);
    expect(criteria.exclusionFlags).toEqual([]);
    expect(criteria.includeStretchJobs).toBe(false);
    expect(() => searchCriteriaSchema.parse(criteria)).not.toThrow();
  });

  it("keeps explicit roles from the form instead of expanding to the whole family", () => {
    const criteria = criteriaFromGoalInput({ ...goalInput, roles: ["BACKEND"] });
    expect(criteria.roles).toEqual(["BACKEND"]);
  });
});

describe("mergeCriteriaPatch", () => {
  it("replaces array fields rather than merging them", () => {
    const base = criteriaFromGoalInput(goalInput);
    const merged = mergeCriteriaPatch(base, { regions: ["BUSAN"] });
    expect(merged.regions).toEqual(["BUSAN"]);
  });

  it("leaves fields untouched when the patch omits them", () => {
    const base = criteriaFromGoalInput(goalInput);
    const merged = mergeCriteriaPatch(base, { techStack: ["Java"] });
    expect(merged.regions).toEqual(base.regions);
    expect(merged.techStack).toEqual(["Java"]);
  });

  it("ignores an empty companySizes patch (a session should never end up with zero sizes)", () => {
    const base = criteriaFromGoalInput(goalInput);
    const merged = mergeCriteriaPatch(base, { companySizes: [] });
    expect(merged.companySizes).toEqual(base.companySizes);
  });

  it("replaces refined conditions and the stretch-job setting from a patch", () => {
    const base = criteriaFromGoalInput(goalInput);
    const merged = mergeCriteriaPatch(base, {
      workModes: ["HYBRID"],
      workScheduleFlags: ["FLEXIBLE"],
      exclusionFlags: ["DISPATCH"],
      includeStretchJobs: true,
    });

    expect(merged.workModes).toEqual(["HYBRID"]);
    expect(merged.workScheduleFlags).toEqual(["FLEXIBLE"]);
    expect(merged.exclusionFlags).toEqual(["DISPATCH"]);
    expect(merged.includeStretchJobs).toBe(true);
  });
});
