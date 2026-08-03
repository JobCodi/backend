import { describe, expect, it } from "vitest";
import { isDomainFullyDisallowed, isPathAllowed, parseRobotsTxt, selectGroup } from "../crawl/robots.js";

describe("parseRobotsTxt + selectGroup", () => {
  it("prefers a group matching our User-Agent token over the wildcard group", () => {
    const text = [
      "User-agent: *",
      "Disallow: /private",
      "",
      "User-agent: JobCodiBot",
      "Disallow: /",
      "Allow: /jobs",
    ].join("\n");
    const groups = parseRobotsTxt(text);
    const group = selectGroup(groups, "JobCodiBot/0.1 (+https://jobcodi.example/bot)");
    expect(group?.agents).toEqual(["jobcodibot"]);
  });

  it("falls back to the wildcard group when no specific match exists", () => {
    const text = ["User-agent: *", "Disallow: /admin"].join("\n");
    const groups = parseRobotsTxt(text);
    const group = selectGroup(groups, "JobCodiBot/0.1");
    expect(group?.agents).toEqual(["*"]);
  });

  it("returns null when there is no matching group at all", () => {
    const groups = parseRobotsTxt("");
    expect(selectGroup(groups, "JobCodiBot/0.1")).toBeNull();
  });
});

describe("isPathAllowed", () => {
  it("blocks the whole domain on Disallow: /", () => {
    const [group] = parseRobotsTxt("User-agent: *\nDisallow: /");
    expect(isDomainFullyDisallowed(group ?? null)).toBe(true);
  });

  it("allows everything when robots.txt has no matching group", () => {
    expect(isPathAllowed(null, "/any/path")).toBe(true);
  });

  it("applies the longest-match rule, and Allow wins a length tie over Disallow", () => {
    const [group] = parseRobotsTxt(["User-agent: *", "Disallow: /jobs", "Allow: /jobs"].join("\n"));
    expect(isPathAllowed(group ?? null, "/jobs")).toBe(true);
  });

  it("lets a longer Allow override a shorter Disallow prefix", () => {
    const [group] = parseRobotsTxt(
      ["User-agent: *", "Disallow: /search", "Allow: /search/public"].join("\n"),
    );
    expect(isPathAllowed(group ?? null, "/search/public/page")).toBe(true);
    expect(isPathAllowed(group ?? null, "/search/private")).toBe(false);
  });
});
