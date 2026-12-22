# Term Nee (เทอมนี้)

Academic study planner for Chulalongkorn University students — plan courses across semesters, build conflict-free timetables, track credits and GPAX, and browse curriculum roadmaps with official references.

Live app: **[termnee.cu-planner.workers.dev](https://termnee.cu-planner.workers.dev)**

## Features

- **Semester & Curriculum Planning** — Supports faculties and study paths with English course titles, revision/cohort selectors, and roadmaps (including Computer Science B.Sc. 2023 / 2566 single-major co-op).
- **Timetable Builder** — Build and inspect weekly schedules with section choices and conflict awareness.
- **GPAX & Honors Forecasting** — Track grades, credits, and projected GPAX against degree targets.
- **Course Search Integration** — Queries [CU Get Reg](https://cugetreg.com/about) via a read-only API using only course keywords, type, and term (grades, scores, and personal plans are never sent).
- **Private Cloud Sync** — Sign in with Google to save plans, grades, and preferences to Cloudflare D1 per account, with JSON backup import/export.

## Development

Requires **Node.js 22.13+**.

- `npm run dev` — Run a local demo at `http://127.0.0.1:4173/__local-demo` (in-memory data, resets on restart).
- `npm run build` — Bundle the web app, assets, and API proxy into a Cloudflare Worker at `dist/server/index.js`.
- `npm test` — Run curriculum and worker test suites (mocked Google OAuth, D1 permissions, backup validation, and catalog rate limits).

## Deployment (Cloudflare Workers)

1. Create a **D1** database and bind it as `DB` in `wrangler.jsonc`. Apply the schema from `drizzle/0000_account_plans.sql`.
2. Create an **OAuth 2.0 Web Application** client in Google Auth Platform with:
   - Authorized redirect URI: `https://termnee.cu-planner.workers.dev/auth/google/callback`
   - Audience set to **External** (when opening to other students).
3. Configure production runtime variables/secrets on the Worker:
   - Secret: `GOOGLE_CLIENT_ID`
   - Secret: `GOOGLE_CLIENT_SECRET`
   - Var: `GOOGLE_REDIRECT_URI` (`https://termnee.cu-planner.workers.dev/auth/google/callback`)

## References & Notes

- Term roadmaps for Computer Science reference the [Department of Mathematics & Computer Science, Chulalongkorn University](https://www.math.sc.chula.ac.th/th/program/undergraduate/computer-science/current-students/).
- Course metadata lookups use [CU Get Reg](https://cugetreg.com/about).
- GPAX and honors calculations are planning aids; always verify official rules and eligibility with the [Office of the Registrar](https://www.reg.chula.ac.th/th/information/regulations/) (especially for retaken courses, transferred credits, or special study periods).
- Additional local testing notes are in [`LOCAL.md`](LOCAL.md), and the curriculum coverage report is in [`coverage.html`](coverage.html).
