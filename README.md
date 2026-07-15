# JobCodi Backend

NestJS backend for **JobCodi**, an AI-based job discovery and recommendation platform.

## Role

The backend owns API contracts, authentication, user profile data, resume analysis orchestration, recommendation scoring, report generation, and integration boundaries with AI providers or external job data sources.

## Current MVP API

### Onboarding drafts

The first implemented API slice is a JSON-file-backed onboarding draft API. It keeps the API contract stable for frontend integration while remaining lightweight before PostgreSQL/MikroORM schema work begins. In development, drafts are stored at `data/onboarding-drafts.json` by default; override this with `JOBCODI_DRAFT_STORE_PATH`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/onboarding-drafts` | Create a draft snapshot. |
| `GET` | `/api/onboarding-drafts/:draftId` | Read a draft snapshot. |
| `PATCH` | `/api/onboarding-drafts/:draftId` | Update draft progress and payload. |
| `POST` | `/api/onboarding-drafts/:draftId/complete` | Mark a draft complete and return a report reference. |
| `GET` | `/api/reports` | List completed report summaries in latest-completed order. |
| `GET` | `/api/reports/:reportId` | Read a completed report summary by report ID. |

The payload follows the frontend contract documented in `JobCodi/frontend` at `docs/onboarding-api.md`.

## Planned Stack

- Runtime: Node.js LTS
- Framework: NestJS
- Language: TypeScript strict mode
- API style: REST first; GraphQL can be added only if a real client need appears
- Validation: DTO + class-validator or Zod boundary validation
- ORM / Database access: MikroORM
- Testing: Jest unit/e2e tests
- Database: PostgreSQL recommended unless the schema decision changes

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

## Local Setup

```bash
npm install
npm run lint
npm run test
npm run build
npm run test:e2e
```

Run locally:

```bash
npm run start:dev
# API root: http://localhost:4000/api
```

For frontend integration QA, allow the local frontend origin and point the frontend at this API:

```bash
# backend
PORT=4010 FRONTEND_ORIGIN=http://localhost:3001 npm run start:dev

# frontend
NEXT_PUBLIC_API_BASE_URL=http://localhost:4010 npm run dev
```

## MikroORM Rules

- Use MikroORM for entity mapping, repositories, migrations, and unit-of-work behavior.
- Keep entities under the owning domain module or `src/database/entities` when shared across modules.
- Generate migrations for schema changes; do not rely on automatic schema sync in production.
- Keep persistence models separate from public response DTOs.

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
FRONTEND_ORIGIN=http://localhost:3000,http://localhost:3001,http://localhost:3002
JOBCODI_DRAFT_STORE_PATH=data/onboarding-drafts.json
DATABASE_URL=postgresql://user:***@localhost:5432/jobcodi
MIKRO_ORM_DEBUG=true
AI_PROVIDER=
AI_API_KEY=
```

## Repository Workflow

1. Start from a GitHub Issue.
2. Create a branch from `main`.
3. Implement with tests.
4. Open a PR using the organization template.
5. Include command output for verification.
