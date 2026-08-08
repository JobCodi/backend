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
}
