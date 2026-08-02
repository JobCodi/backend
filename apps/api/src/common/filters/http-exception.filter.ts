import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { Response } from "express";
import { DomainException } from "../exceptions/domain.exception";

/**
 * Normalizes every thrown error into rest-api.md §1's error envelope:
 * `{ error: { code, message, details } }`. Unknown errors are logged with
 * only a bare message (never a prompt, key, or raw user answer — Rules.md)
 * and returned to the client as a generic 500.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("ExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof DomainException) {
      response.status(exception.getStatus()).json({
        error: { code: exception.code, message: exception.message, details: exception.details },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message = extractMessage(payload) ?? exception.message;
      response.status(status).json({
        error: { code: httpStatusToCode(status), message, details: [] },
      });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.message : "Unknown error");
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: { code: "INTERNAL_ERROR", message: "예상치 못한 오류가 발생했습니다.", details: [] },
    });
  }
}

function extractMessage(payload: unknown): string | null {
  if (typeof payload === "string") {
    return payload;
  }
  if (
    typeof payload === "object" &&
    payload !== null &&
    "message" in payload &&
    typeof (payload as { message: unknown }).message === "string"
  ) {
    return (payload as { message: string }).message;
  }
  return null;
}

function httpStatusToCode(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return "VALIDATION_FAILED";
    case HttpStatus.NOT_FOUND:
      return "NOT_FOUND";
    case HttpStatus.CONFLICT:
      return "CONFLICT";
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return "UNPROCESSABLE_ENTITY";
    case HttpStatus.TOO_MANY_REQUESTS:
      return "RATE_LIMITED";
    case HttpStatus.UNAUTHORIZED:
      return "UNAUTHORIZED";
    default:
      return "ERROR";
  }
}
