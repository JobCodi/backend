import { Controller, Get, Param } from "@nestjs/common";
import { JobsService } from "./jobs.service";

interface JobDetailResponse {
  readonly id: string;
  readonly title: string;
  readonly companyName: string;
  readonly url: string;
  readonly duplicates: readonly { readonly sourceId: string; readonly url: string }[];
  readonly status: string;
}

/** rest-api.md §6 — metadata + original link only, never the posting body. */
@Controller("jobs")
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get(":id")
  async getJob(@Param("id") id: string): Promise<JobDetailResponse> {
    const entity = await this.jobsService.getEntityOrThrow(id);
    const duplicates = await this.jobsService.findByDedupeKeys([entity.dedupeKey]);
    return {
      id: entity.id,
      title: entity.title,
      companyName: entity.companyName,
      url: entity.url,
      duplicates: duplicates
        .filter((duplicate) => duplicate.id !== entity.id)
        .map((duplicate) => ({ sourceId: duplicate.sourceId, url: duplicate.url })),
      status: entity.status,
    };
  }
}
