import { describe, expect, it } from "vitest";
import type { RawPosting } from "../../../contracts/src/index.js";
import { normalizePosting } from "../normalize.js";

const basePosting: RawPosting = {
  sourceKey: "posting-1",
  title: "백엔드 개발자",
  companyName: "JobCodi",
  url: "https://careers.example.com/jobs/1",
  regionText: "서울",
  employmentTypeText: "정규직",
  experienceText: "신입",
  salaryText: null,
  jobCategoryText: "백엔드",
  employeeCount: null,
  isPublicSector: false,
  isForeignCompany: false,
  postedAt: null,
  closesAt: null,
  extractableText: null,
};

describe("normalizePosting outbound URL boundary", () => {
  it.each(["https://careers.example.com/jobs/1", "http://jobs.example.com/1"])(
    "preserves an HTTP(S) posting URL: %s",
    (url) => {
      expect(normalizePosting({ ...basePosting, url }, "source")).toMatchObject({ url });
    },
  );

  it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "/relative-job", "not a URL"])(
    "drops a non-HTTP(S) posting URL: %s",
    (url) => {
      expect(normalizePosting({ ...basePosting, url }, "source")).toBeNull();
    },
  );
});
