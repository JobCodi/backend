import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { DailyFeedSummary } from "./entities/daily-feed-summary.entity";

export interface DailyFeedSummaryInput {
  readonly userId: string;
  readonly sessionId: string;
  readonly refreshDate: string;
  readonly newCount: number;
  readonly closingSoonCount: number;
  readonly removedCount: number;
  readonly generatedAt: Date;
}

@Injectable()
export class DailyFeedSummaryService {
  constructor(@InjectRepository(DailyFeedSummary) private readonly summaries: EntityRepository<DailyFeedSummary>) {}

  async upsert(input: DailyFeedSummaryInput): Promise<DailyFeedSummary> {
    const existing = await this.summaries.findOne({ userId: input.userId, sessionId: input.sessionId, refreshDate: input.refreshDate });
    const summary = existing ?? new DailyFeedSummary();
    summary.userId = input.userId;
    summary.sessionId = input.sessionId;
    summary.refreshDate = input.refreshDate;
    summary.newCount = input.newCount;
    summary.closingSoonCount = input.closingSoonCount;
    summary.removedCount = input.removedCount;
    summary.generatedAt = input.generatedAt;
    await this.summaries.getEntityManager().persistAndFlush(summary);
    return summary;
  }
}
