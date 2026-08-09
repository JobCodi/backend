import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Patch, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseOrThrow } from "../../common/utils/validate.util";
import { UserAuthGuard } from "../user-auth/user-auth.guard";
import { UserAuthService } from "../user-auth/user-auth.service";
import { APPLICATION_STATUSES } from "./entities/user-job-application.entity";
import { UserJobApplicationService, type UpdateApplicationInput } from "./user-job-application.service";

const ApplicationUpdateSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  plannedAt: z.string().datetime().nullable().optional(),
  appliedAt: z.string().datetime().nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
}).refine((input) => Object.keys(input).length > 0, { message: "변경할 값을 하나 이상 입력해주세요." });

@Controller()
@UseGuards(UserAuthGuard)
export class UserJobApplicationController {
  constructor(
    private readonly applications: UserJobApplicationService,
    private readonly userAuthService: UserAuthService,
  ) {}

  @Get("applications")
  async list(@Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    return this.applications.listForUser(user.id);
  }

  @Get("applications/reminders")
  async reminders(@Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    const reminders = await this.applications.listDeadlineReminders(user.id);
    return { reminders };
  }

  @Put("jobs/:jobId/application")
  @HttpCode(HttpStatus.OK)
  async add(@Param("jobId") jobId: string, @Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const user = await this.userAuthService.authenticate(authorization);
    return this.applications.addToBoard(user.id, jobId);
  }

  @Patch("applications/:id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    const input = parseOrThrow(ApplicationUpdateSchema, body);
    const user = await this.userAuthService.authenticate(authorization);
    const update: UpdateApplicationInput = {
      ...input,
      plannedAt: input.plannedAt === undefined ? undefined : input.plannedAt === null ? null : new Date(input.plannedAt),
      appliedAt: input.appliedAt === undefined ? undefined : input.appliedAt === null ? null : new Date(input.appliedAt),
    };
    return this.applications.update(user.id, id, update);
  }
}
