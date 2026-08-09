import { Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { Inject } from "@nestjs/common";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { parseOrThrow } from "../../common/utils/validate.util";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SessionNotFoundException, RateLimitedException, JobNotFoundException } from "../../common/exceptions/domain.exception";
import { assertSessionNotExpired } from "../sessions/session-lifecycle.util";
import { FeedService } from "./feed.service";
import { UserAuthService } from "../user-auth/user-auth.service";

interface FeedQuery {
  readonly cursor?: string;
  readonly limit?: string;
  readonly sort?: string;
  readonly minScore?: string;
  readonly preference?: string;
}

@Controller("sessions")
export class FeedController {
  constructor(
    private readonly feedService: FeedService,
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    private readonly userAuthService: UserAuthService,
  ) {}

  private async getSessionOrThrow(id: string): Promise<DiscoverySession> {
    const session = await this.sessionRepo.findOne({ id });
    if (session === null) {
      throw new SessionNotFoundException();
    }
    assertSessionNotExpired(session);
    return session;
  }

  @Get(":id/feed")
  async getFeed(
    @Param("id") id: string,
    @Query() query: FeedQuery,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    await this.getSessionOrThrow(id);
    const user = await this.userAuthService.authenticateOptional(authorization);

    const page = parseOrThrow(this.contracts.pageRequestSchema, {
      cursor: query.cursor ?? null,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      sort: query.sort,
      minScore: query.minScore !== undefined ? Number(query.minScore) : undefined,
      preference: query.preference,
    });

    const response = await this.feedService.getFeed(id, page, user?.id ?? null);
    if (response === null) {
      return { status: "collecting", progress: { completedSources: 0, totalSources: 0 } };
    }
    return response;
  }

  @Get(":id/feed/:itemId")
  async getFeedItem(
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    await this.getSessionOrThrow(id);
    const user = await this.userAuthService.authenticateOptional(authorization);
    const item = await this.feedService.getFeedItem(id, itemId, user?.id ?? null);
    if (item === null) {
      throw new JobNotFoundException();
    }
    return item;
  }

  @Post(":id/feed/refresh")
  @HttpCode(HttpStatus.ACCEPTED)
  async refresh(@Param("id") id: string): Promise<{ readonly status: string }> {
    const session = await this.getSessionOrThrow(id);
    const result = await this.feedService.refresh(session);
    if (!result.ok) {
      throw new RateLimitedException(`5분에 1회만 새로고침할 수 있습니다. ${Math.ceil(result.retryAfterMs / 1000)}초 후 다시 시도해주세요.`);
    }
    return { status: "collecting" };
  }
}
