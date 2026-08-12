import { describe, expect, it } from "vitest";
import type { NormalizedPosting } from "../../contracts/index.js";
import { computeDedupeKey, groupByDedupeKey, normalizeTitle, withDedupeKey } from "../dedupe.js";

function makePosting(overrides: Partial<NormalizedPosting>): NormalizedPosting {
  return {
    sourceId: "saramin",
    sourceKey: "s-1",
    dedupeKey: "",
    title: "백엔드 개발자 (신입/경력) [정규직]",
    companyName: "토스페이먼츠",
    companyNameRaw: "(주)토스페이먼츠",
    companySize: "MID",
    companySizeInferred: false,
    jobFamily: "DEV",
    roles: ["BACKEND"],
    regionCode: "SEOUL",
    regionDetail: "강남구",
    employmentType: "FULL_TIME",
    experienceLevels: ["ENTRY"],
    experienceRequirementKind: "ENTRY",
    minExperienceYears: null,
    maxExperienceYears: null,
    workModes: [],
    workScheduleFlags: [],
    exclusionFlags: [],
    salaryMin: null,
    salaryMax: null,
    salaryText: "회사 내규에 따름",
    techStack: ["Java", "Spring"],
    keywords: [],
    url: "https://example.invalid/1",
    postedAt: new Date("2026-07-29T00:00:00Z"),
    closesAt: null,
    isRolling: true,
    contentHash: "hash-1",
    ...overrides,
  };
}

describe("normalizeTitle", () => {
  it("strips bracketed content and experience/employment suffixes", () => {
    expect(normalizeTitle("백엔드 개발자 (신입/경력) [정규직]")).toBe("백엔드 개발자");
  });

  it("collapses whitespace and punctuation", () => {
    expect(normalizeTitle("풀스택  개발자 - React/Node")).toBe("풀스택 개발자 react node");
  });
});

describe("computeDedupeKey", () => {
  it("is stable for equivalent company/title/region combinations", () => {
    const a = computeDedupeKey("(주)토스페이먼츠", "백엔드 개발자 (신입/경력)", "SEOUL");
    const b = computeDedupeKey("토스페이먼츠", "백엔드 개발자 [정규직]", "SEOUL");
    expect(a).toBe(b);
  });

  it("differs when region differs", () => {
    const a = computeDedupeKey("토스페이먼츠", "백엔드 개발자", "SEOUL");
    const b = computeDedupeKey("토스페이먼츠", "백엔드 개발자", "BUSAN");
    expect(a).not.toBe(b);
  });
});

describe("groupByDedupeKey", () => {
  it("picks official-api over ats-api over html-crawl as the representative", () => {
    const official = withDedupeKey(makePosting({ sourceId: "saramin" }));
    const ats = withDedupeKey(makePosting({ sourceId: "greenhouse" }));
    const crawl = withDedupeKey(makePosting({ sourceId: "html-crawl" }));

    const groups = groupByDedupeKey([
      { posting: crawl, sourceKind: "html-crawl" },
      { posting: ats, sourceKind: "ats-api" },
      { posting: official, sourceKind: "official-api" },
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.representative.sourceId).toBe("saramin");
    expect([...(groups[0]?.duplicateSourceIds ?? [])].sort()).toEqual(["greenhouse", "html-crawl"]);
  });

  it("breaks ties within the same source kind by most recent postedAt", () => {
    const older = withDedupeKey(
      makePosting({ sourceId: "work24", postedAt: new Date("2026-07-01T00:00:00Z") }),
    );
    const newer = withDedupeKey(
      makePosting({ sourceId: "saramin", postedAt: new Date("2026-07-20T00:00:00Z") }),
    );

    const groups = groupByDedupeKey([
      { posting: older, sourceKind: "official-api" },
      { posting: newer, sourceKind: "official-api" },
    ]);

    expect(groups[0]?.representative.sourceId).toBe("saramin");
  });

  it("keeps unrelated postings in separate groups", () => {
    const first = withDedupeKey(makePosting({ sourceId: "work24" }));
    const second = withDedupeKey(makePosting({ sourceId: "saramin", title: "프론트엔드 개발자", companyName: "다른회사" }));

    const groups = groupByDedupeKey([
      { posting: first, sourceKind: "official-api" },
      { posting: second, sourceKind: "official-api" },
    ]);

    expect(groups).toHaveLength(2);
  });
});
