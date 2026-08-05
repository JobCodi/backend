import { Collection } from "@mikro-orm/core";
import { CrawlSiteService } from "../crawl-site.service";
import { BuiltinCrawlPluginRegistry } from "../plugins/builtin-crawl-plugin.registry";

function createService(): { readonly service: CrawlSiteService; readonly sites: unknown[] } {
  const sites: unknown[] = [];
  const repository = {
    find: async () => sites,
    findOne: async (where: { readonly id: string }) => sites.find((site) => (
      typeof site === "object" && site !== null && "id" in site && site.id === where.id
    )) ?? null,
    getEntityManager: () => ({
      persistAndFlush: async (site: unknown) => { sites.push(site); },
      flush: async () => undefined,
    }),
  };
  return { service: new CrawlSiteService(repository as never, new BuiltinCrawlPluginRegistry()), sites };
}

describe("CrawlSiteService", () => {
  beforeEach(() => {
    jest.spyOn(Collection.prototype, "add").mockImplementation(function mockAdd(this: Collection<object>) {
      return this;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("creates a draft site only for valid built-in plugin configuration and HTTPS public URLs", async () => {
    const { service } = createService();

    const site = await service.create({
      displayName: "예시 채용",
      pluginId: "generic-static-list",
      pluginConfig: {
        itemSelector: ".job-card",
        titleSelector: ".title",
        linkSelector: "a",
        companySelector: ".company",
      },
      termsUrl: "https://example.com/terms",
      entryUrls: ["https://careers.example.com/jobs", "https://careers.example.com/engineering"],
    });

    expect(site.status).toBe("draft");
    expect(site.pluginId).toBe("generic-static-list");
    await expect(service.create({
      displayName: "잘못된 URL",
      pluginId: "generic-static-list",
      pluginConfig: {},
      termsUrl: "https://example.com/terms",
      entryUrls: ["http://localhost/jobs"],
    })).rejects.toThrow("validation");
    await expect(service.create({
      displayName: "알 수 없는 플러그인",
      pluginId: "unknown-plugin",
      pluginConfig: {},
      termsUrl: "https://example.com/terms",
      entryUrls: ["https://careers.example.com/jobs"],
    })).rejects.toThrow("Unknown plugin ID");
  });

  it("allows only draft → pending_review → active → suspended transitions", async () => {
    const { service } = createService();
    const site = await service.create({
      displayName: "예시 채용",
      pluginId: "generic-static-list",
      pluginConfig: { itemSelector: ".job", titleSelector: ".title", linkSelector: "a", companySelector: ".company" },
      termsUrl: "https://example.com/terms",
      entryUrls: ["https://careers.example.com/jobs"],
    });

    await service.submitForReview(site);
    await service.approve(site, "admin");
    await service.suspend(site);

    expect(site.status).toBe("suspended");
    expect(site.approvedBy).toBe("admin");
    await expect(service.approve(site, "admin")).rejects.toThrow("state");
  });

  it("lists sites and finds a configured site by ID for administrator actions", async () => {
    const { service } = createService();
    const site = await service.create({
      displayName: "예시 채용",
      pluginId: "generic-static-list",
      pluginConfig: { itemSelector: ".job", titleSelector: ".title", linkSelector: "a", companySelector: ".company" },
      termsUrl: "https://example.com/terms",
      entryUrls: ["https://careers.example.com/jobs"],
    });

    await expect(service.list()).resolves.toEqual([site]);
    await expect(service.findById(site.id)).resolves.toBe(site);
    await expect(service.findById("missing")).resolves.toBeNull();
  });
});
