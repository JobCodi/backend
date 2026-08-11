import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { parseOrThrow } from "../../common/utils/validate.util";
import { UserAuthGuard } from "./user-auth.guard";
import { UserAuthService, type UserIdentity, type UserLoginResult } from "./user-auth.service";

const RegisterRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(256),
  displayName: z.string().trim().min(1).max(80),
});

const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
});

const RefreshTokenRequestSchema = z.object({
  refreshToken: z.string(),
});

@Controller("auth")
export class UserAuthController {
  constructor(private readonly userAuthService: UserAuthService) {}

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() body: unknown): Promise<UserLoginResult> {
    const input = parseOrThrow(RegisterRequestSchema, body);
    return this.userAuthService.register(input.email, input.password, input.displayName);
  }

  @Post("login")
  async login(@Body() body: unknown): Promise<UserLoginResult> {
    const input = parseOrThrow(LoginRequestSchema, body);
    return this.userAuthService.login(input.email, input.password);
  }

  @Post("refresh")
  async refresh(@Body() body: unknown): Promise<UserLoginResult> {
    const input = parseOrThrow(RefreshTokenRequestSchema, body);
    return this.userAuthService.refresh(input.refreshToken);
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() body: unknown): Promise<void> {
    const input = parseOrThrow(RefreshTokenRequestSchema, body);
    await this.userAuthService.logout(input.refreshToken);
  }

  @Get("me")
  @UseGuards(UserAuthGuard)
  async me(@Headers("authorization") authorization: string | undefined): Promise<{ readonly user: UserIdentity }> {
    return { user: await this.userAuthService.authenticate(authorization) };
  }
}
