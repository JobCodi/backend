import { describe, expect, it } from "vitest";
import {
  countBand,
  COUNT_BAND_HEALTHY_MAX,
  COUNT_BAND_NARROW_MAX,
  MAX_SOURCE_QUERY_TERMS,
  sourceQueryTerms,
} from "./query.js";
import type { CriteriaQuery } from "./query.js";

const query: CriteriaQuery = {
  jobFamily: "DEV",
  roles: ["BACKEND"],
  companySizes: [],
  regions: [],
  employmentTypes: [],
  experienceLevel: null,
  techStack: [" Node.js ", "Node.js"],
  keywords: [" 백엔드 ", "B2B", "B2B"],
  excludeKeywords: [],
  salaryMin: null,
};

describe("countBand", () => {
  it("classifies the narrow band inclusively", () => {
    expect(countBand(0)).toBe("too_narrow");
    expect(countBand(COUNT_BAND_NARROW_MAX)).toBe("too_narrow");
  });

  it("classifies the healthy band", () => {
    expect(countBand(COUNT_BAND_NARROW_MAX + 1)).toBe("healthy");
    expect(countBand(COUNT_BAND_HEALTHY_MAX)).toBe("healthy");
  });

  it("classifies the too-broad band", () => {
    expect(countBand(COUNT_BAND_HEALTHY_MAX + 1)).toBe("too_broad");
  });
});

describe("sourceQueryTerms", () => {
  it("역할 taxonomy, 명시 키워드, 기술을 우선순위대로 trim·exact dedupe 한다", () => {
    const terms = sourceQueryTerms(query);

    expect(terms).toEqual([
      "백엔드",
      "서버 개발",
      "백엔드 개발",
      "server",
      "backend",
      "B2B",
      "Node.js",
    ]);
  });

  it("역할을 선택하지 않은 경우에만 직군 라벨을 대체 검색어로 쓴다", () => {
    expect(sourceQueryTerms({ ...query, roles: [], keywords: [], techStack: [] })).toEqual(["개발"]);
    expect(
      sourceQueryTerms({ ...query, roles: ["BACKEND"], keywords: [], techStack: [] }),
    ).not.toContain("개발");
  });

  it("공식 API 요청 URL을 안전하게 유지하도록 검색어 수를 제한한다", () => {
    const keywords = Array.from({ length: 10 }, (_, index) => `keyword-${index}`);
    const techStack = Array.from({ length: 15 }, (_, index) => `tech-${index}`);
    const terms = sourceQueryTerms({
      ...query,
      roles: [
        "BACKEND",
        "FRONTEND",
        "FULLSTACK",
        "MOBILE",
        "DEVOPS",
        "DATA_ENGINEER",
        "ML_ENGINEER",
        "QA",
        "SECURITY",
        "EMBEDDED",
      ],
      keywords,
      techStack,
    });

    expect(terms).toHaveLength(MAX_SOURCE_QUERY_TERMS);
    expect(terms).toEqual(expect.arrayContaining(["백엔드", "서버 개발", "keyword-0", "tech-0"]));
    expect(terms).toEqual(expect.arrayContaining([...keywords, ...techStack]));
  });
});
