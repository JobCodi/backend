import { SessionNotFoundException, SessionStateInvalidException } from "../../common/exceptions/domain.exception";
import { DiscoverySession } from "./entities/discovery-session.entity";

/**
 * `discovery_session.expires_at` is `created_at + 24h` (data-model.md). An
 * expired session is treated as not-found rather than exposing internal
 * lifecycle state to the client (rest-api.md's 404 semantics). This flips
 * the in-memory `status` to `abandoned` too, so a caller that goes on to
 * flush the entity persists the transition.
 */
export function assertSessionNotExpired(session: DiscoverySession): void {
  if (session.expiresAt.getTime() < Date.now()) {
    session.status = "abandoned";
    throw new SessionNotFoundException();
  }
}

export function assertSessionStatus(session: DiscoverySession, expected: string, message?: string): void {
  if (session.status !== expected) {
    throw new SessionStateInvalidException(message);
  }
}
