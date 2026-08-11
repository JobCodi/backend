import { Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { SessionNotFoundException } from "../../common/exceptions/domain.exception";
import { UserAuthService } from "../user-auth/user-auth.service";
import { DiscoverySession } from "./entities/discovery-session.entity";
import { assertSessionNotExpired } from "./session-lifecycle.util";

@Injectable()
export class SessionAccessService {
  constructor(
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    private readonly userAuthService: UserAuthService,
  ) {}

  async getSessionOrThrow(id: string, authorization: string | undefined): Promise<DiscoverySession> {
    const session = await this.sessionRepo.findOne({ id });
    if (session === null) {
      throw new SessionNotFoundException();
    }
    assertSessionNotExpired(session);

    if (session.ownerUserId === null) {
      return session;
    }

    try {
      const user = await this.userAuthService.authenticate(authorization);
      if (user.id !== session.ownerUserId) {
        throw new SessionNotFoundException();
      }
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof SessionNotFoundException) {
        throw new SessionNotFoundException();
      }
      throw error;
    }

    return session;
  }
}
