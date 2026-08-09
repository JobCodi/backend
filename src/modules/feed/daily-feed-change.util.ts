export interface DailyFeedChangeInput {
  readonly previousPostingIds: readonly string[];
  readonly currentPostings: readonly { id: string; closesAt: Date | null; isRolling: boolean }[];
  readonly now: Date;
}

export interface DailyFeedChange {
  readonly newCount: number;
  readonly removedCount: number;
  readonly closingSoonCount: number;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export function calculateDailyFeedChange(input: DailyFeedChangeInput): DailyFeedChange {
  if (input.previousPostingIds.length === 0) {
    return { newCount: 0, removedCount: 0, closingSoonCount: 0 };
  }

  const previous = new Set(input.previousPostingIds);
  const current = new Set(input.currentPostings.map((posting) => posting.id));
  const deadline = input.now.getTime() + THREE_DAYS_MS;
  const closingSoonCount = input.currentPostings.filter((posting) =>
    !posting.isRolling && posting.closesAt !== null && posting.closesAt.getTime() > input.now.getTime() && posting.closesAt.getTime() <= deadline,
  ).length;

  return {
    newCount: input.currentPostings.filter((posting) => !previous.has(posting.id)).length,
    removedCount: input.previousPostingIds.filter((id) => !current.has(id)).length,
    closingSoonCount,
  };
}
