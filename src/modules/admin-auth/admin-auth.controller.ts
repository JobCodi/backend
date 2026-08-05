import { Body, Controller, Get, Headers, Post } from "@nestjs/common";
import { z } from "zod";
import { parseOrThrow } from "../../common/utils/validate.util";
import { AdminAuthService, type AdminIdentity, type AdminLoginResult } from "./admin-auth.service";

const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
});

@Controller("admin/auth")
export class AdminAuthController {
  constructor(private readonly adminAuthService: AdminAuthService) {}

  @Post("login")
  async login(@Body() body: unknown): Promise<AdminLoginResult> {
    const input = parseOrThrow(LoginRequestSchema, body);
    return this.adminAuthService.login(input.email, input.password);
  }

  @Get("me")
  async me(@Headers("authorization") authorization: string | undefined): Promise<{ readonly admin: AdminIdentity }> {
    return { admin: await this.adminAuthService.authenticate(authorization) };
  }
}
