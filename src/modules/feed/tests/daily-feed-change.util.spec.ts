import { calculateDailyFeedChange } from "../daily-feed-change.util";

describe("calculateDailyFeedChange", () => {
  it("counts new, removed, and closing-soon postings against the prior feed", () => {
    const now = new Date("2026-08-10T00:00:00.000Z");

    expect(
      calculateDailyFeedChange({
        previousPostingIds: ["kept", "removed"],
        currentPostings: [
          { id: "kept", closesAt: new Date("2026-08-15T00:00:00.000Z"), isRolling: false },
          { id: "new-soon", closesAt: new Date("2026-08-11T12:00:00.000Z"), isRolling: false },
          { id: "new-rolling", closesAt: null, isRolling: true },
        ],
        now,
      }),
    ).toEqual({ newCount: 2, removedCount: 1, closingSoonCount: 1 });
  });

  it("treats the first collection as a zero-change baseline", () => {
    expect(
      calculateDailyFeedChange({
        previousPostingIds: [],
        currentPostings: [{ id: "first", closesAt: new Date("2026-08-11T00:00:00.000Z"), isRolling: false }],
        now: new Date("2026-08-10T00:00:00.000Z"),
      }),
    ).toEqual({ newCount: 0, removedCount: 0, closingSoonCount: 0 });
  });
});
