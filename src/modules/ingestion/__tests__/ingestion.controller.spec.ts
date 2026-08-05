import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { AdminUnauthorizedException } from "../../../common/exceptions/domain.exception";
import { IngestionController } from "../ingestion.controller";

const validSiteInput = {
  displayName: "예시 채용",
  pluginId: "generic-static-list",
  pluginConfig: { itemSelector: ".job", titleSelector: ".title", linkSelector: "a", companySelector: ".company" },
  termsUrl: "https://example.com/terms",
  entryUrls: ["https://careers.example.com/jobs"],
};

function createController(site: { readonly id: string; readonly status: "draft" | "pending_review" | "active" | "suspended" } | null = null) {
  const ingestionService = { listSources: jest.fn(), collectFor: jest.fn().mockResolvedValue({}) };
  const crawlSiteService = {
    create: jest.fn().mockResolvedValue(site ?? { id: "site-1", status: "draft", ...validSiteInput, entryUrls: { getItems: () => [] } }),
    list: jest.fn().mockResolvedValue(site === null ? [] : [site]),
    findById: jest.fn().mockResolvedValue(site),
    submitForReview: jest.fn().mockResolvedValue(undefined),
    approve: jest.fn().mockResolvedValue(undefined),
    suspend: jest.fn().mockResolvedValue(undefined),
  };
  const pluginRegistry = { list: () => [{ id: "generic-static-list", displayName: "범용 정적 공고 목록" }] };
  const controller = new IngestionController(
    ingestionService as never,
    { get: () => "admin-secret" } as never,
    { criteriaQuerySchema: { safeParse: () => ({ success: true, data: {} }) } } as never,
    crawlSiteService as never,
    pluginRegistry as never,
    { authenticate: jest.fn((authorization: string | undefined) => authorization === undefined ? Promise.reject(new AdminUnauthorizedException()) : Promise.resolve({ email: "admin@jobcodi.test" })) } as never,
  );
  return { controller, ingestionService, crawlSiteService };
}

describe("IngestionController crawl-site administration", () => {
  it("requires X-Admin-Token for plugin and crawl-site administration", async () => {
    const { controller } = createController();

    await expect(controller.getPlugins(undefined, undefined)).rejects.toMatchObject({ getStatus: expect.any(Function) });
    await expect(controller.getPlugins(undefined, "Bearer session-token")).resolves.toMatchObject({ plugins: expect.any(Array) });
    await expect(controller.createCrawlSite(undefined, undefined, validSiteInput)).rejects.toMatchObject({ getStatus: expect.any(Function) });
  });

  it("maps invalid plugin settings to a bad request", async () => {
    const { controller, crawlSiteService } = createController();
    crawlSiteService.create.mockRejectedValueOnce(new Error("validation: Plugin configuration is invalid."));

    await expect(controller.createCrawlSite("admin-secret", undefined, validSiteInput)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("transitions an existing site and rejects an unknown site", async () => {
    const pendingSite = { id: "site-1", status: "pending_review" as const, entryUrls: { getItems: () => [] } };
    const { controller, crawlSiteService } = createController(pendingSite);
    crawlSiteService.approve.mockImplementation(async (site: { status: string }) => { site.status = "active"; });

    await expect(controller.transitionCrawlSite("admin-secret", undefined, "site-1", { status: "active" })).resolves.toMatchObject({ status: "active" });
    expect(crawlSiteService.approve).toHaveBeenCalledWith(pendingSite, "admin");

    const missing = createController();
    await expect(missing.controller.transitionCrawlSite("admin-secret", undefined, "missing", { status: "active" })).rejects.toBeInstanceOf(NotFoundException);
  });

  it("rejects manual execution for a pending site without collecting", async () => {
    const pendingSite = { id: "site-1", sourceId: "site_site-1", status: "pending_review" as const };
    const { controller, ingestionService } = createController(pendingSite);

    await expect(controller.triggerCrawlSiteRun("admin-secret", undefined, "site-1", { query: {} })).rejects.toBeInstanceOf(ConflictException);
    expect(ingestionService.collectFor).not.toHaveBeenCalled();
  });
});
