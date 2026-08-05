import { describe, expect, it } from "vitest";
import { genericStaticListPlugin } from "../generic-static-list.plugin.js";

const config = {
  itemSelector: ".job-card",
  titleSelector: ".title",
  linkSelector: "a.detail",
  companySelector: ".company",
  regionSelector: ".region",
};

const html = `
  <section class="job-card">
    <a class="detail" href="/jobs/123"><span class="title">백엔드 개발자</span></a>
    <span class="company">예시 주식회사</span>
    <span class="region">서울 강남구</span>
  </section>
`;

describe("genericStaticListPlugin", () => {
  it("converts configured static job cards into RawPosting metadata", () => {
    const postings = genericStaticListPlugin.extract(html, {
      siteId: "site-1",
      sourceId: "site_site-1",
      entryUrl: "https://careers.example.com/jobs",
      fetchContext: { signal: new AbortController().signal, maxResults: 10, userAgent: "test" },
    }, config);

    expect(postings).toEqual([
      expect.objectContaining({
        sourceKey: "https://careers.example.com/jobs/123",
        title: "백엔드 개발자",
        companyName: "예시 주식회사",
        url: "https://careers.example.com/jobs/123",
        regionText: "서울 강남구",
        extractableText: "백엔드 개발자 예시 주식회사 서울 강남구",
      }),
    ]);
  });

  it("rejects an entry URL outside the HTTPS public-web boundary", () => {
    expect(genericStaticListPlugin.validateEntryUrl(new URL("http://careers.example.com/jobs"), config)).toContain("HTTPS");
    expect(genericStaticListPlugin.validateEntryUrl(new URL("https://localhost/jobs"), config)).toContain("public");
  });

  it("skips cards without required metadata and outbound links outside the site hostname", () => {
    const postings = genericStaticListPlugin.extract(`
      <section class="job-card">
        <a class="detail" href="https://other.example/jobs/1"><span class="title">외부 링크</span></a>
        <span class="company">예시 주식회사</span>
      </section>
      <section class="job-card">
        <a class="detail" href="/jobs/2"></a>
        <span class="company">예시 주식회사</span>
      </section>
    `, {
      siteId: "site-1",
      sourceId: "site_site-1",
      entryUrl: "https://careers.example.com/jobs",
      fetchContext: { signal: new AbortController().signal, maxResults: 10, userAgent: "test" },
    }, config);

    expect(postings).toEqual([]);
  });
});
