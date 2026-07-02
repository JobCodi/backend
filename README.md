# JIKMUPICK Backend

NestJS backend for **직무픽**, an AI-based job discovery and recommendation platform.

## Role

The backend owns API contracts, authentication, user profile data, resume analysis orchestration, recommendation scoring, report generation, and integration boundaries with AI providers or external job data sources.

## Planned Stack

- Runtime: Node.js LTS
- Framework: NestJS
- Language: TypeScript strict mode
- API style: REST first; GraphQL can be added only if a real client need appears
- Validation: DTO + class-validator or Zod boundary validation
- Testing: Jest unit/e2e tests
- Database: TBD after schema design

## MVP Domains

```text
Auth / User
Onboarding Profile
AI Job Interview
Resume Analysis
Recommendation
Report
Job Posting Matching (post-MVP)
```

## Suggested Initial Setup

```bash
npm i -g @nestjs/cli
nest new backend --package-manager npm
npm run start:dev
npm run test
```

If the project is already generated, use normal NestJS commands:

```bash
npm install
npm run lint
npm run test
npm run build
```

## API Design Rules

- DTOs must validate all external input.
- Every recommendation response must include a reason, not only a score.
- Separate current-fit jobs from preparation-needed jobs.
- Do not leak prompts, provider keys, or raw private resume data in logs.
- Keep API responses frontend-friendly and documented.

## Environment

Create `.env` locally. Do not commit secrets.

```bash
NODE_ENV=development
PORT=4000
DATABASE_URL=
AI_PROVIDER=
AI_API_KEY=
```

## Repository Workflow

1. Start from a GitHub Issue.
2. Create a branch from `main`.
3. Implement with tests.
4. Open a PR using the organization template.
5. Include command output for verification.
