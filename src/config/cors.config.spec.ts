import { allowedFrontendOrigins, allowedHttpMethods } from "./cors.config";

describe("allowedFrontendOrigins", () => {
  it("uses the local frontend allowlist when FRONTEND_ORIGIN is unset", () => {
    expect(allowedFrontendOrigins(undefined)).toEqual([
      "http://localhost:3000",
      "http://localhost:3001",
      "http://localhost:3002",
    ]);
  });

  it("splits and trims configured frontend origins while removing blanks", () => {
    expect(allowedFrontendOrigins(" https://app.jobcodi.example, ,https://staging.jobcodi.example ")).toEqual([
      "https://app.jobcodi.example",
      "https://staging.jobcodi.example",
    ]);
  });
});

describe("allowedHttpMethods", () => {
  it("allows PUT for authenticated preference updates", () => {
    expect(allowedHttpMethods()).toContain("PUT");
  });

  it("allows DELETE for authenticated resource removal", () => {
    expect(allowedHttpMethods()).toContain("DELETE");
  });
});
