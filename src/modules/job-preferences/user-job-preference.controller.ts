import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseOrThrow } from "../../common/utils/validate.util";
import { UserAuthGuard } from "../user-auth/user-auth.guard";
import { UserAuthService } from "../user-auth/user-auth.service";
import { UserJobPreferenceService, type JobPreferenceResponse } from "./user-job-preference.service";

const PreferenceRequestSchema = z.object({
  preference: z.enum(["saved", "excluded", "none"]),
});

@Controller("jobs")
export class UserJobPreferenceController {
  constructor(
    private readonly preferences: UserJobPreferenceService,
    private readonly userAuthService: UserAuthService,
  ) {}

  @Put(":jobId/preference")
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  async setPreference(
    @Param("jobId") jobId: string,
    @Body() body: unknown,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<JobPreferenceResponse> {
    const input = parseOrThrow(PreferenceRequestSchema, body);
    const user = await this.userAuthService.authenticate(authorization);
    return this.preferences.setPreference(user.id, jobId, input.preference);
  }
}
