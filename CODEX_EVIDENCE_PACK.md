# Phoneify Codex Evidence Pack

This file records the Codex work stages, model and reasoning-effort information, tests, and deployment status. It contains no evaluation score or score matrix. The temporary evaluation plan remains separate.

## Verified v1.9.5 release

- **Release `v1.9.5`.** [Commit `f251aa0`](https://github.com/HJXCODE-810/Project_Phoneify/commit/f251aa0) was merged into `main` by [PR #34](https://github.com/HJXCODE-810/Project_Phoneify/pull/34) as [merge commit `87f792c`](https://github.com/HJXCODE-810/Project_Phoneify/commit/87f792c08e900df5c3e900926a9717d70e78c56e) on 2026-12-12. The release branch and merge were checked against GitHub on 2026-12-17.
- **Hosted checks on the merge.** [CI run #126](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009664), [CodeQL run #127](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009669), and [secret-scan run #127](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009679) completed successfully. CI included backend workflow tests, the frontend production build, backend and email JavaScript syntax checks, and the synthetic desktop/mobile Playwright walkthrough.
- **Vercel checks on the merge.** GitHub reported success for the [Phoneify frontend](https://vercel.com/hrithik-jeraths-projects/phoneify/BPmAuz3cWfujX2h5nC1ZjHzXWa26) and [email service](https://vercel.com/hrithik-jeraths-projects/project_phoneify-email-service/5faypaaiZggW3Z8msc2e9hdKFpxQ).
- **Render.** The [configuration](render.yaml) deploys the backend and worker from `main`. A separate Render deployment record for `v1.9.5` was not checked. The synthetic browser test and deployment checks do not establish a live transaction or email delivery.

## Earlier release evidence

- **Production release:** `v1.9.2` (`9d4dbbf`) was merged to `main` through [PR #31](https://github.com/HJXCODE-810/Project_Phoneify/pull/31), producing merge commit `d6cc9c2`.
- **Hosted checks:** PR-head [CI run #106](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48943961663), [CodeQL run #107](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48943961640), and [secret-scan run #107](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48943961693) succeeded. CI ran the backend workflow suite, frontend production build, and backend/email syntax checks.
- **Vercel production statuses:** the Phoneify frontend and email-service deployment checks succeeded on `d6cc9c2`: [frontend](https://vercel.com/hrithik-jeraths-projects/phoneify/3WJsqpjdEPfxT3j3vriL1CSYhe1R) and [email service](https://vercel.com/hrithik-jeraths-projects/project_phoneify-email-service/v6Fx1PGswWx9nefNpebE34qrnLbo). The production frontend is [phoneify.vercel.app](https://phoneify.vercel.app).
- **Render services:** the backend and worker are configured to deploy from `main` in [render.yaml](render.yaml). The project owner previously confirmed the `v1.9.2` production deployments were complete. A separate Render dashboard record was not available for that check.
- **Subsequent work:** lifecycle checkpoints, listing evidence, PWA support, and the Playwright walkthrough reached public `main` through [PR #33](https://github.com/HJXCODE-810/Project_Phoneify/pull/33). The public [project storyboard](https://phoneify.vercel.app/project-demo) was previously recorded as reachable. The `v1.9.2` checks above apply to that earlier release.

OpenAI Codex was used as the development environment. The initial and subsequent automated checks ran locally and in GitHub Actions; OpenAI is not Phoneify's CI or deployment host.

## Lifecycle stages

| Stage | Codex work and project artifacts | Recorded state |
| --- | --- | --- |
| Understand | Reviewed the challenge brief and repository, framed Phoneify around buyer listing transparency and seller quote changes, and compared the flow with Cashify. | Product framing and relevant repository context are recorded in the [README](README.md) and application flows. |
| Plan | Mapped scope and trade-offs; retained the existing customer, executive, admin, negotiation, and identity-verification workflows. Deployment responsibilities are mapped in [DEPLOYMENT_ENVIRONMENT.md](DEPLOYMENT_ENVIRONMENT.md). | Existing project plan and release scope. No payment gateway or autonomous transaction behavior was added. |
| Design | Refined the homepage hero and Buy listing/detail experience; designed admin listing evidence, lifecycle checkpoints, and a mobile-installable PWA path. | The changes are included in `v1.9.5`. The synthetic storyboard is available in the source at `/project-demo`. |
| Build | Implemented the buyer catalog and seller trade-in flow; added listing evidence, admin lifecycle checkpoints, PWA support, focused trade-in navigation, and cancellation-review safeguards. | The changes are included in the `v1.9.5` merge. The final presentation and PDF are in the repository root. |
| Test | Added workflow regression tests, production builds, syntax checks, and a synthetic buyer/seller Playwright walkthrough. | The `v1.9.5` merge CI passed all four jobs. Earlier local results are recorded below. |
| Review | Reviewed changes against project security and workflow constraints; CI also ran CodeQL and secret scanning. | CodeQL and secret scan succeeded on the `v1.9.5` merge commit. |
| Document | Maintained [AGENTS.md](AGENTS.md), [README.md](README.md), the [deployment guide](DEPLOYMENT_ENVIRONMENT.md), this evidence pack, and the [submission demo guide](submission/PHONEIFY_GFG_CODEX_DEMO_GUIDE.md). | Repository documents cover setup, workflow limits, and release evidence. The final 18-slide presentation and PDF export are included in the repository root; the deck explains the product and includes 11 customer, executive, and admin screenshots with personal contact details masked. Original Codex session exports or judge-accessible screenshots still need to be attached separately. |
| Ship | Merged `v1.9.5` through PR #34 and checked the Vercel statuses on the merge commit. Render backend/worker deploy from `main` by configuration. | Both Vercel checks succeeded. A separate Render deployment record was not checked. |
| Automate | Added GitHub Actions workflow tests/build/syntax checks. The daily summary uses Vercel scheduling, a protected backend handoff, and an idempotent worker path. | CI configuration is active; the cron workflow is covered by mocked tests and has no live email claim in this pack. |

## Uncommitted work after v1.9.5 (2026-12-17)

The following work is present in the local checkout and is outside the `v1.9.5` merge.

- **Customer care:** added the optional [ARIA voice desk](aria-worker/README.md) with a LiveKit worker, Groq speech and language models, and read-only order and valuation tools. The backend scopes tool results to the signed-in customer. Call and request budgets limit usage, and text lookup remains available when voice is disabled or limited. Provider plan and billing settings still require operator verification.
- **Customer care review:** added [response instructions](aria-worker/instructions.py), [synthetic conversation scenarios](aria-worker/customer-care-scenarios.md), and an [admin tool evaluation](backend/src/services/ariaEvaluationService.js) using synthetic records. The [recorded model samples](aria-worker/customer-care-evaluation.md) describe both successful responses and remaining issues. They do not establish live speech quality or repeatability.
- **Inventory and catalog:** linked completed, QC-passed trade-ins to matching resale inventory. Added customer stock labels without exact counts, model search and price ranges across the public catalog, and responsive filter styling.
- **Session handling:** reset the idle timestamp on OTP login, synchronized activity across tabs, and prevented late responses from an older session from logging out a newer one. The client warns at 28 minutes and signs out after 30 minutes of inactivity. The backend token lifetime defaults to one day and remains configurable through `JWT_EXPIRES_IN`.

Local checks and their limits are recorded below. No deployment, hosted scan, or provider billing verification was performed for this work.

## Maintenance included in v1.9.5 (2026-12-12)

- Tightened admin cancellation review so a closed order with a stale pending request cannot be approved or rejected; the admin UI now flags the inconsistency and disables review actions. A mocked backend regression case covers a cancelled order whose request remains `requested`.
- Focused trade-in links now render only the selected order even if the API response includes other trade-ins. The detail page starts at the top on client-side navigation and provides a Back action to the prior in-app page, with the dashboard as a direct-entry fallback.
- These changes are included in [commit `f251aa0`](https://github.com/HJXCODE-810/Project_Phoneify/commit/f251aa0) and the PR #34 merge checks above.

## Model and reasoning-effort record

Use only model/effort values available from session metadata or explicitly confirmed by the project owner. Do not infer model settings from commits. The original conversation exports remain the primary source for turn-level provenance.

| Date / work item | Model | Reasoning effort | Source and attribution |
| --- | --- | --- | --- |
| 2026-12-05 to 2026-12-06: contest review, scoped changes, and workflow checks | `gpt-6-luna` | `high`: 8 contexts; `xhigh`: 14 contexts (22 total) | Local rollout metadata for thread `01a2475f-0f22-7123-bcca-6a1818745bdf`; effort counts are aggregate, not assigned to individual stages. |
| 2026-12-11: business-model review and project lifecycle storyboard | `gpt-6-luna` | `xhigh` | Configured metadata for Codex chat **Clarify Phoneify’s business model**, thread `01a26648-30ad-7b23-9f04-e859555f5966`. |
| 2026-12-11/12: homepage/Buy visual refinement and spacing correction | `gpt-6-luna` | `xhigh` | Model and effort confirmed by the project owner; associated with commit `01b7d78`. |
| 2026-12-12: Vercel cron backend-readiness handling (`v1.9.1`) | `gpt-6-luna` | `xhigh` | Model and effort confirmed by the project owner; associated with commit `8cd9b90`. |
| 2026-12-12: homepage hero frame animation (`v1.9.2`) | `gpt-6-luna` | `xhigh` | Model and effort confirmed by the project owner; associated with commit `9d4dbbf` and PR #31. |
| Later lifecycle, listing-evidence, PWA, and Playwright work | `gpt-6-sol` | `medium` | Model and effort confirmed by the project owner on 2026-12-12 for this later work; no turn-level attribution is inferred. |
| 2026-12-17: ARIA customer care, voice desk, and inventory | `gpt-6-luna` | `xhigh` | Model and effort confirmed by the project owner. |
| 2026-12-17: catalog and session maintenance | `gpt-6-luna` | `xhigh` | Model and effort confirmed by the project owner. |

## Codex capabilities used

- **Repository understanding and planning:** reviewed the existing architecture and kept customer, executive, and admin workflows in scope; the decisions and service boundaries are recorded in [AGENTS.md](AGENTS.md) and [DEPLOYMENT_ENVIRONMENT.md](DEPLOYMENT_ENVIRONMENT.md).
- **Implementation and testing:** changed the application across frontend and backend paths, added mocked Node workflow tests and a synthetic [Playwright walkthrough](frontend/e2e/README.md), and used local build and syntax checks. These checks do not exercise real customer orders or hosted secrets.
- **Review, documentation, and release support:** used pull requests and GitHub Actions, documented the eight required lifecycle stages here, and linked only the specific hosted checks and deployment evidence recorded above. The public [submission pack](submission/README.md) supplies the demo narrative and its limits.

## Test and release record

- **v1.9.5 merge:** [CI #126](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009664) passed the backend workflow suite, frontend build, syntax checks, and synthetic Playwright walkthrough. [CodeQL #127](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009669) and [secret scan #127](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/48971009679) also succeeded on `87f792c`.
- **Release dependency advisories (2026-12-17).** Local lockfile-only `npm audit` attempts for the root, frontend, and email service at `f251aa0` returned no advisory data. No dependency-audit result is established by those attempts.
- **Initial test baseline:** `npm test` passed 16 tests locally for the v1.2 work. GitHub Actions [run #36](https://github.com/HJXCODE-810/Project_Phoneify/actions/runs/47609586652) passed backend tests, frontend build, and syntax checks on commit `83ea9d3`.
- **v1.9.2:** local backend suite passed 95 tests; the PR-head CI, CodeQL, and secret-scan runs linked above succeeded. Vercel reported successful frontend and email-service deployments for merge commit `d6cc9c2`.
- **Recorded later local verification:** 117 Node tests passed, the frontend production build passed, and the synthetic Playwright buyer/seller walkthrough passed on desktop Chromium and Pixel 5 mobile emulation (2/2). These are recorded results from before the later merge, not a fresh run for this documentation update. The browser test mocks API calls and blocks external requests; it verifies the local demo flow, not production transactions.
- **Documentation update check (2026-12-12):** `npm test` passed 121/121 on the local `v1.9.4` checkout. This did not rerun the frontend build, Playwright, or hosted scans.
- **Cancellation and trade-in navigation maintenance (2026-12-12):** `npm test` passed 122/122 and the frontend production build passed. The updated Playwright workflow was attempted but could not launch because the configured Chromium executable is not installed in this environment; no browser assertions are reported as passed. No deployment or hosted scan was performed.
- **Uncommitted checkout verification (2026-12-17).** An earlier working-tree snapshot passed `npm test` 131/131 and a Vite production build with environment-file loading disabled, with a chunk-size warning. Further working-tree edits were present by the end of this update, so these results do not cover those edits. The previously recorded local Playwright run passed 16/16 using Edge on desktop and Pixel 5 emulation, covering the marketplace walkthrough, ARIA text fallback and restock controls, catalog filters, and session regressions. Browser APIs were mocked and external requests blocked. A fresh rerun could not complete after Edge launch timed out. Python worker tests and live model samples were not rerun.
