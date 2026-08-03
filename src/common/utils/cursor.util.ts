/**
 * Opaque pagination cursors. rest-api.md's example (`"eyJyIjoyMH0"`) decodes
 * to `{"r":20}` — a rank-based cursor for the feed — so feed pagination
 * follows that shape. `encodeOffsetCursor`/`decodeOffsetCursor` are a
 * simpler offset-based cursor used only by the internal `JobQueryPort`
 * search (the MCP `search_jobs` tool), which isn't part of the mandated
 * REST contract.
 */
export interface RankCursor {
  readonly r: number;
}

export function encodeRankCursor(rank: number): string {
  return Buffer.from(JSON.stringify({ r: rank })).toString("base64url");
}

export function decodeRankCursor(cursor: string | null | undefined): number {
  if (cursor === null || cursor === undefined || cursor.length === 0) {
    return 0;
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Partial<RankCursor>;
    return typeof parsed.r === "number" && Number.isFinite(parsed.r) && parsed.r >= 0 ? parsed.r : 0;
  } catch {
    return 0;
  }
}

export function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset })).toString("base64url");
}

export function decodeOffsetCursor(cursor: string | null | undefined): number {
  if (cursor === null || cursor === undefined || cursor.length === 0) {
    return 0;
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { offset?: unknown };
    return typeof parsed.offset === "number" && parsed.offset >= 0 ? parsed.offset : 0;
  } catch {
    return 0;
  }
}
