# JIKMUPICK Backend Rules

This document defines the default backend structure and TypeScript conventions for the JIKMUPICK NestJS project.

## 1. Project Structure

Use a feature-first NestJS structure. Keep domain code close to the module that owns it.

```text
src/
├── main.ts
├── app.module.ts
├── common/
│   ├── constants/
│   ├── decorators/
│   ├── dto/
│   ├── exceptions/
│   ├── filters/
│   ├── guards/
│   ├── interceptors/
│   ├── pipes/
│   ├── types/
│   └── utils/
├── config/
│   ├── env.schema.ts
│   └── configuration.ts
├── database/
│   ├── migrations/
│   ├── mikro-orm.config.ts
│   ├── entities/                  # shared entities only
│   └── database.module.ts
├── modules/
│   ├── auth/
│   ├── users/
│   ├── onboarding/
│   ├── job-interview/
│   ├── resume-analysis/
│   ├── recommendation/
│   ├── reports/
│   └── jobs/
└── shared/
    ├── interfaces/
    ├── result.ts
    └── validators/
```

### Feature module shape

```text
modules/<feature>/
├── <feature>.module.ts
├── <feature>.controller.ts
├── <feature>.service.ts
├── dto/
│   ├── create-*.dto.ts
│   └── update-*.dto.ts
├── entities/                      # MikroORM entities owned by this feature
├── repositories/                  # custom repositories only when needed
├── types/
├── tests/
│   ├── <feature>.service.spec.ts
│   └── <feature>.controller.spec.ts
└── README.md              # optional for complex domains
```

### MikroORM rules

- MikroORM is the default ORM for this backend.
- Define entities with explicit property types and relations.
- Prefer feature-owned entities; use `src/database/entities` only for shared cross-domain entities.
- Use migrations for schema changes. Do not use production schema sync.
- Keep entity classes out of public API responses; map entities to response DTOs.
- Avoid lazy-loading surprises in controllers. Load required relations intentionally in services/repositories.
- Transactions must be explicit for multi-write use cases.

### Boundary rules

- Controllers only handle transport concerns: routing, status codes, request/response mapping.
- Services contain application logic and orchestration.
- Domain validation belongs in DTOs, schema validators, or domain services.
- Do not import from another feature module's internal files. Export public providers through the module.
- Keep AI-provider prompts, scoring logic, and private resume data out of logs.

## 2. TypeScript Conventions

### Strictness

- `strict` must stay enabled.
- Do not use `any`. Use `unknown`, generics, DTOs, or explicit interfaces.
- Do not use `@ts-ignore`. Fix the type or isolate the unsafe boundary with validation.
- Avoid non-null assertions (`!`). Prefer explicit guards.
- Prefer `interface` for public object shapes and DTO-like contracts.
- Prefer `type` for unions, utility/computed types, and discriminated unions.

### Naming

- Files: kebab-case (`resume-analysis.service.ts`).
- Classes: PascalCase (`ResumeAnalysisService`).
- Interfaces: PascalCase without `I` prefix (`UserProfile`).
- Types/unions: PascalCase (`RecommendationResult`).
- Constants: SCREAMING_SNAKE_CASE for global constants, camelCase for local constants.
- DTOs: `CreateXDto`, `UpdateXDto`, `XResponseDto`.

### Imports

- Use type-only imports when possible: `import type { User } from './types';`
- Avoid deep imports across modules.
- Prefer path aliases only when configured and consistent.

### Error handling

- Use NestJS HTTP exceptions at controller/transport boundaries.
- Use typed domain errors or `Result<T, E>` for business logic that can fail predictably.
- External provider calls must normalize errors before returning to controllers.

### Validation

- Validate all external input.
- DTOs must not be passive bags of optional fields unless the endpoint truly supports partial input.
- Never trust uploaded resume text, URLs, or AI output without validation/sanitization.

### Testing

- Every non-trivial service needs unit tests.
- API endpoints that define product behavior need e2e tests.
- Tests must cover success, validation failure, and authorization failure where applicable.
- PRs must include real command output: `npm run test`, `npm run lint`, or `npm run build` once scripts exist.

## 3. Issue-based Workflow

- Do not start implementation without a GitHub Issue.
- Branch names should reference the issue: `feat/<issue-number>-short-name`, `fix/<issue-number>-short-name`.
- PRs must link the issue with `Closes #<number>` or `Refs #<number>`.
- Keep each PR scoped to one issue and one clear behavior change.
