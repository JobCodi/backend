import { SessionNotFoundException, SessionStateInvalidException } from "../../../common/exceptions/domain.exception";
import { DiscoverySession } from "../entities/discovery-session.entity";
import { assertSessionNotExpired, assertSessionStatus } from "../session-lifecycle.util";

function makeSession(expiresAt: Date, status = "interviewing"): DiscoverySession {
  const session = new DiscoverySession(expiresAt);
  session.status = status;
  return session;
}

describe("assertSessionNotExpired", () => {
  it("does nothing for a session that has not expired", () => {
    const session = makeSession(new Date(Date.now() + 60_000));
    expect(() => assertSessionNotExpired(session)).not.toThrow();
  });

  it("throws SessionNotFoundException and flips status to abandoned once expired", () => {
    const session = makeSession(new Date(Date.now() - 1000));
    expect(() => assertSessionNotExpired(session)).toThrow(SessionNotFoundException);
    expect(session.status).toBe("abandoned");
  });
});

describe("assertSessionStatus", () => {
  it("passes when the status matches", () => {
    const session = makeSession(new Date(Date.now() + 60_000), "criteria_ready");
    expect(() => assertSessionStatus(session, "criteria_ready")).not.toThrow();
  });

  it("throws SessionStateInvalidException (409) when the status does not match", () => {
    const session = makeSession(new Date(Date.now() + 60_000), "interviewing");
    expect(() => assertSessionStatus(session, "criteria_ready")).toThrow(SessionStateInvalidException);
  });
});
