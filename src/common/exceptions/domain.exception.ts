import { HttpException, HttpStatus } from "@nestjs/common";

export interface ErrorDetail {
  readonly field?: string;
  readonly message: string;
}

/**
 * Base for every domain-level error the root NestJS app throws. The global exception
 * filter (`common/filters/http-exception.filter.ts`) renders these as
 * `{ error: { code, message, details } }` per rest-api.md §1. Messages
 * here must never embed prompts, provider keys, or raw user answers
 * (Rules.md).
 */
export class DomainException extends HttpException {
  readonly code: string;
  readonly details: readonly ErrorDetail[];

  constructor(code: string, message: string, status: HttpStatus, details: readonly ErrorDetail[] = []) {
    super({ code, message, details }, status);
    this.code = code;
    this.details = details;
  }
}

export class ValidationFailedException extends DomainException {
  constructor(details: readonly ErrorDetail[]) {
    super("VALIDATION_FAILED", "입력값 검증에 실패했습니다.", HttpStatus.BAD_REQUEST, details);
  }
}

export class SessionNotFoundException extends DomainException {
  constructor() {
    super("SESSION_NOT_FOUND", "세션을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
  }
}

export class JobNotFoundException extends DomainException {
  constructor() {
    super("JOB_NOT_FOUND", "공고를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
  }
}

export class SessionStateInvalidException extends DomainException {
  constructor(message = "현재 상태에서 허용되지 않는 요청입니다.") {
    super("SESSION_STATE_INVALID", message, HttpStatus.CONFLICT);
  }
}

export class DuplicateEmailException extends DomainException {
  constructor() {
    super("CONFLICT", "이미 등록된 이메일입니다.", HttpStatus.CONFLICT);
  }
}

export class TurnBudgetExceededException extends DomainException {
  constructor() {
    super("TURN_BUDGET_EXCEEDED", "대화 턴을 모두 사용했습니다.", HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

export class RateLimitedException extends DomainException {
  constructor(message = "요청이 너무 잦습니다. 잠시 후 다시 시도해주세요.") {
    super("RATE_LIMITED", message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

export class AiProviderUnavailableException extends DomainException {
  constructor() {
    super("AI_PROVIDER_UNAVAILABLE", "AI 서비스에 일시적으로 연결할 수 없습니다.", HttpStatus.SERVICE_UNAVAILABLE);
  }
}

export class CollectionFailedException extends DomainException {
  constructor() {
    super("COLLECTION_FAILED", "채용 공고를 가져오지 못했습니다.", HttpStatus.SERVICE_UNAVAILABLE);
  }
}

export class AdminUnauthorizedException extends DomainException {
  constructor() {
    super("ADMIN_UNAUTHORIZED", "관리자 인증에 실패했습니다.", HttpStatus.UNAUTHORIZED);
  }
}
