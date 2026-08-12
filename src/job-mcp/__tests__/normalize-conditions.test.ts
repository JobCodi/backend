import { describe, expect, it } from "vitest";
import type { RawPosting } from "../../contracts/index.js";
import {
  normalizePosting,
  parseEmploymentType,
  parseExperienceLevels,
  parseExperienceRequirement,
  parseExclusionFlags,
  parseWorkModes,
  parseWorkScheduleFlags,
} from "../normalize.js";

const rawPosting: RawPosting = {
  sourceKey: "condition-1",
  title: "백엔드 개발자",
  companyName: "JobCodi",
  url: "https://careers.example.com/jobs/condition-1",
  regionText: "서울",
  employmentTypeText: "채용연계형 인턴",
  experienceText: "경력 1~3년",
  workModeText: "주 3일 출근, 재택 병행",
  workScheduleText: "유연근무제, 야간 당직 포함",
  salaryText: null,
  jobCategoryText: "백엔드",
  employeeCount: null,
  isPublicSector: false,
  isForeignCompany: false,
  postedAt: null,
  closesAt: null,
  extractableText: "인력 파견 및 지방 발령 가능",
};

describe("refined condition normalization", () => {
  it.each([
    ["신입", { kind: "ENTRY", minExperienceYears: 0, maxExperienceYears: 0 }],
    ["신입·경력 무관", { kind: "ANY", minExperienceYears: null, maxExperienceYears: null }],
    ["신입·경력", { kind: "ANY", minExperienceYears: null, maxExperienceYears: null }],
    ["신입/경력", { kind: "ANY", minExperienceYears: null, maxExperienceYears: null }],
    ["신입 경력", { kind: "ANY", minExperienceYears: null, maxExperienceYears: null }],
    ["무관", { kind: "ANY", minExperienceYears: null, maxExperienceYears: null }],
    ["경력 1~3년", { kind: "RANGE", minExperienceYears: 1, maxExperienceYears: 3 }],
    ["경력 2년 이상", { kind: "MINIMUM", minExperienceYears: 2, maxExperienceYears: null }],
    ["경력 5년 이하", { kind: "MAXIMUM", minExperienceYears: null, maxExperienceYears: 5 }],
    [null, { kind: "UNSPECIFIED", minExperienceYears: null, maxExperienceYears: null }],
  ])("parses Korean experience requirement %s", (text, expected) => {
    expect(parseExperienceRequirement(text)).toEqual(expected);
  });

  it.each([
    ["신입", ["ENTRY"]],
    [
      "신입·경력 무관",
      ["ENTRY", "YEAR_1", "YEAR_2", "YEAR_3", "YEAR_4_TO_5", "YEAR_6_TO_8", "YEAR_9_PLUS"],
    ],
    [
      "경력 무관",
      ["ENTRY", "YEAR_1", "YEAR_2", "YEAR_3", "YEAR_4_TO_5", "YEAR_6_TO_8", "YEAR_9_PLUS"],
    ],
    ["경력 1~3년", ["YEAR_1", "YEAR_2", "YEAR_3"]],
    ["경력 4~8년", ["YEAR_4_TO_5", "YEAR_6_TO_8"]],
    ["경력 2년 이상", ["YEAR_2", "YEAR_3", "YEAR_4_TO_5", "YEAR_6_TO_8", "YEAR_9_PLUS"]],
    ["경력 5년 이하", ["ENTRY", "YEAR_1", "YEAR_2", "YEAR_3", "YEAR_4_TO_5"]],
    ["경력", []],
    ["인턴", []],
    [null, []],
  ])("명시적 경력 요건 %s에서 지원 가능한 세분화 경력 레벨을 산출한다", (text, expected) => {
    expect(parseExperienceLevels(text)).toEqual(expected);
  });

  it("prioritizes conversion internship over generic internship", () => {
    expect(parseEmploymentType("채용연계형 인턴")).toBe("CONVERSION_INTERN");
    expect(parseEmploymentType("체험형 인턴")).toBe("EXPERIENCE_INTERN");
  });

  it("only recognizes explicit work and exclusion signals", () => {
    expect(parseWorkModes("사무실 출근, 재택 병행, 완전 원격 가능")).toEqual([
      "ONSITE",
      "HYBRID",
      "REMOTE",
    ]);
    expect(parseWorkScheduleFlags("주간 근무, 유연근무제, 야간 당직")).toEqual([
      "DAYTIME",
      "FLEXIBLE",
      "SHIFT_NIGHT",
    ]);
    expect(parseExclusionFlags("인력 파견, 고객사 상주, 전국 배치")).toEqual([
      "DISPATCH",
      "OUTSOURCED_ONSITE",
      "RELOCATION",
    ]);
    expect(parseExclusionFlags("좋은 근무 환경")).toEqual([]);
  });

  it.each([
    ["파견 아님"],
    ["교대근무 없음"],
    ["지방 발령 없음"],
    ["고객사 상주하지 않음"],
  ])("does not emit an exclusion flag for an explicitly negated condition: %s", (text) => {
    expect(parseExclusionFlags(text)).toEqual([]);
  });

  it.each([
    ["인력 파견", ["DISPATCH"]],
    ["고객사 상주", ["OUTSOURCED_ONSITE"]],
    ["야간 당직", ["SHIFT_NIGHT"]],
    ["전국 배치", ["RELOCATION"]],
  ])("preserves an explicit exclusion signal: %s", (text, expected) => {
    expect(parseExclusionFlags(text)).toEqual(expected);
  });

  it("adds the normalized refined fields without retaining raw work text", () => {
    const normalized = normalizePosting(rawPosting, "source");

    expect(normalized).toMatchObject({
      experienceRequirementKind: "RANGE",
      minExperienceYears: 1,
      maxExperienceYears: 3,
      employmentType: "CONVERSION_INTERN",
      workModes: ["ONSITE", "HYBRID"],
      workScheduleFlags: ["FLEXIBLE", "SHIFT_NIGHT"],
      exclusionFlags: ["DISPATCH", "SHIFT_NIGHT", "RELOCATION"],
    });
    expect(normalized).not.toHaveProperty("workModeText");
    expect(normalized).not.toHaveProperty("workScheduleText");
  });
});
