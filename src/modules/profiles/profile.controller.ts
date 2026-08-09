import { Controller, Get, Headers, UseGuards } from "@nestjs/common";
import { UserAuthGuard } from "../user-auth/user-auth.guard";
import { UserAuthService } from "../user-auth/user-auth.service";
import { ProfileService } from "./profile.service";

@Controller("profiles")
export class ProfileController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly userAuthService: UserAuthService,
  ) {}

  @Get("active")
  @UseGuards(UserAuthGuard)
  async getActive(@Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    return { profile: await this.profiles.getActiveProfile(user.id) };
  }

  @Get("active/criteria-comparison")
  @UseGuards(UserAuthGuard)
  async getCriteriaComparison(@Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    return { comparison: await this.profiles.getCriteriaComparison(user.id) };
  }

  @Get("active/daily-summary")
  @UseGuards(UserAuthGuard)
  async getDailySummary(@Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    const summary = await this.profiles.getDailySummary(user.id);
    return summary === null ? { summary: null } : {
      summary: {
        refreshDate: summary.refreshDate,
        generatedAt: summary.generatedAt.toISOString(),
        newCount: summary.newCount,
        closingSoonCount: summary.closingSoonCount,
        removedCount: summary.removedCount,
      },
    };
  }
}
