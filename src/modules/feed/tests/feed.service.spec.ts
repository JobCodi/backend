import { FeedService } from "../feed.service";

describe("FeedService.startCollection", () => {
  it("coalesces duplicate scheduling requests for the same feed", async () => {
    let release: (() => void) | undefined;
    const collection = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = new FeedService({} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    const runCollection = jest
      .spyOn(service as unknown as { runCollection(feedId: string): Promise<void> }, "runCollection")
      .mockImplementation(async () => collection);

    service.startCollection("feed-1");
    service.startCollection("feed-1");

    expect(runCollection).toHaveBeenCalledTimes(1);
    release?.();
    await collection;
  });
});
