# Temporary Memory: Phoneify Contest Evaluation Plan

> Internal planning note kept separate from `CODEX_EVIDENCE_PACK.md`. Do not include this temporary score matrix in the submission evidence pack. Estimates are provisional and do not predict judges' results.

> Reevaluated against the user's supplied weights: Lifecycle Coverage and Depth (30), Codex Capability Use and Fit (25), Model and Reasoning-Effort Discipline (20), Working Result and Engineering Craft (15), and Problem Worth Solving and Originality (10). The score includes the later local lifecycle, listing-evidence, PWA, and Playwright increments. Optional user interviews, judge-accessible exports, live payment/transaction proofs, physical-device checks, and hosted browser CI are not treated as requirements or score deductions. This remains a reasoned estimate, not a judge's result or a claim that local increments are part of merged `v1.9.2`.

## Provisional evaluation matrix

| Contest criterion | Current estimate | Maximum | Evidence basis and main gap |
| --- | ---: | ---: | --- |
| Lifecycle Coverage and Depth | 28 | 30 | All eight lifecycle stages are mapped to real project artifacts across versions, with implemented buy/sell/admin workflows and a passing synthetic buyer/seller browser walkthrough. The workflow is broad; the small deduction reflects that trade-in-to-resale unit provenance remains an operator-managed handoff. |
| Codex Capability Use and Fit | 24 | 25 | Codex was applied across repository analysis, planning, visual design, frontend/backend implementation, testing, browser automation, and evidence writing. The work is well matched to the project; one point is reserved because most capability use is concentrated on implementation and verification rather than comparative solution exploration. |
| Model and Reasoning-Effort Discipline | 19 | 20 | Available session metadata records `gpt-6-luna` with 8 `high` and 14 `xhigh` contexts; the owner confirmed `gpt-6-luna` / `xhigh` for follow-up visual and cron work. The effort fits the complex coding tasks; a small reserve remains for finer effort calibration on simpler follow-ups. |
| Working Result and Engineering Craft | 14 | 15 | Current working tree: 117 Node tests and the frontend production build pass; mocked Playwright buyer/seller walkthrough passes on desktop and mobile emulation (2/2). `v1.9.2` is merged and hosted checks passed; later local improvements have not gone through a release cycle. |
| Problem Worth Solving and Originality | 7 | 10 | Phoneify addresses trust and quote-transparency problems in refurbished buying and trade-ins, with per-unit disclosures and a human review/negotiation path. The problem is clear; the market category is established, so the differentiation is focused rather than wholly novel. |
| **Provisional total** | **92** | **100** | Recalculated using the supplied weights; optional validation and submission artifacts were not scored as requirements. |

## Optional improvements (excluded from this score)

These can strengthen the project or its submission, but are not required by the supplied scoring criteria and were not used to deduct points.

1. **Complete Codex provenance:** export the original and relevant follow-up chats, attach evidence for the owner-confirmed `gpt-6-luna` / `xhigh` values on the visual and cron sessions, and map metadata to sessions without guessing. Keep exports available to judges.
2. **Add focused cron readiness tests:** cover health success, timeout/unavailable backend, and trigger-budget boundaries with mocked services. Run the relevant test suite and record results.
3. **Extend the safe end-to-end walkthrough:** the synthetic buyer listing/order and seller quote/submission paths now pass on desktop and mobile emulation. Still demonstrate the admin/executive inspection, negotiation, approval, ID-status, simulated payout, and separate resale-inventory handoffs with synthetic data. Record manual steps; do not imply a completed payment or ID verification.
4. **Verify the shipped UI visually:** open the deployed `v1.9.2` homepage and Buy page at desktop and mobile sizes, capture screenshots, and check scroll animation, reduced-motion behavior, and full-image fit. The new Playwright screenshots are from the local mocked walkthrough; they do not verify the deployed release.
5. **Validate the problem if claiming user impact:** interview recent buyers and sellers, record anonymized observations and task comprehension, and update the worksheet. Do not fabricate participants or outcome metrics.

## Project-scope advancement roadmap

### Implementation progress — December 12, 2026

- Browser walkthrough increment completed locally: one buyer/seller scenario passed for desktop Chrome and Pixel 5 emulation (2/2, 27.1 seconds), with six screenshots and an HTML report. Tests block external browser requests, mock APIs and seed only a synthetic customer session. CI browser job configured; hosted run pending. The existing 117-test Node suite and frontend build also passed after adding Playwright. This closes the synthetic customer-browser demo task; live workflows, admin/executive browser actions and physical-device/PWA installation remain separate checks.

- Listing-evidence increment implemented locally: per-detail Admin-entered/Checked by admin labels, required check methods, server-recorded audit metadata, safe buyer projections, explicit missing common fields, and an available-unit review editor. Restocks reset copied check claims; grouping distinguishes evidence. Full mocked suite: 117 passed. Frontend production build passed; live browser verification is still open.

- PWA increment implemented locally: manifest, generated app/maskable/Apple icons, `/install` with prompt/manual guidance, footer entry, standalone safe areas, production-only worker registration, and a generic offline fallback. No API or private response caching or mutation replay. Build passed; 110 tests passed, including six PWA checks. Physical-phone installation remains unverified; no deployment performed.

- First increment implemented locally: admin Phone Lifecycle tab, existing timestamp timeline, protected paginated API, and append-only refurbishment/QC checkpoints after completed trade-ins. Payout simulation is independent and explicitly labeled.
- Existing pricing, negotiation, final approval, identity verification, order statuses, emails, inventory reservations and resale intake remain authoritative. The tracker does not automatically create or link resale units.
- Verification: 104 backend tests passed (including nine lifecycle tests), frontend production build passed, and backend syntax checks passed. No production services were contacted by the mocked test suite.
- The initial in-app browser attempt at port 5174 timed out. The later Playwright run verified buyer/seller paths only; it did not exercise the admin Phone Lifecycle interface or API.
- Next increment: design an optional source-to-resale-unit association through the existing intake flow, with one source per physical unit, replay protection, and no automatic availability changes. Keep this distinct from the implemented readiness tracker.

This is a portfolio/contest project, not production software. Keep the existing manual payout and operator steps as explicit workflow states. A payment gateway, live payout integration, autonomous agent, or production-service policy work is out of scope unless the project brief changes.

### P0 — Make the implemented workflow easy to demonstrate

- Buyer listing/order and seller quote/submission are covered by a repeatable synthetic Playwright scenario on desktop and mobile emulation. Extend it to show the executive/admin handoffs: inspection, negotiation, final approval, simulated payout status, and separate refurbishment/resale inventory entry.
- Use demo data only; label the storyboard as illustrative and identify which steps are manual.
- Capture a walkthrough and screenshots at desktop and mobile sizes. Include the homepage animation, Buy image fit, and the project storyboard.
- Acceptance: the demo can be replayed consistently without production data, and each shown status matches what the application actually does.

### P1 — Add a lightweight mobile Phoneify helper bot

- Reuse the existing React frontend and PWA foundation for a compact, responsive assistant drawer that works on phone screens; the assistant still requires a network connection.
- Add a narrow chat endpoint to the existing Express API on Render. The frontend calls that endpoint; the backend calls the model provider. Keep the model API key only in Render's server environment, never in `VITE_*` variables or browser code.
- Use `gpt-6-luna` through the Responses API as the initial model candidate. OpenAI currently describes it as an efficient model for focused, high-volume tasks; use low or no reasoning effort for FAQ answers rather than the `xhigh` setting used for coding sessions. Recheck API availability and account limits before implementing. [Model details](https://developers.openai.com/api/docs/models/gpt-6-luna)
- First scope: answer only from a small curated set of Phoneify help content (buying, sell estimates, inspection, negotiation, admin approval, and manual payout timing). If the answer is not in that content, say so and direct the user to support.
- Do not add order-changing tools or autonomous actions. If order-status answers are added later, require login and reuse the existing backend authorization and customer-only ID/status boundaries; start read-only.
- Limit message length and conversation history, cap answer length, add request throttling and a clear error/fallback state. Avoid storing conversations for the project demo.
- Acceptance: mobile chat is usable with keyboard and screen reader, responses stay within approved Phoneify content, unknown questions safely fall back, unauthenticated users cannot see account/order data, and the deployed UI contains no provider secret.

### P2 — Add a human-reviewed inspection-difference prototype (optional AI advancement)

- Start with deterministic checks comparing the seller's original answers and saved quote-rule snapshot with executive inspection findings.
- Show the mismatched fields and clear reasons in an admin/executive review panel; keep the person responsible for any offer or approval decision.
- Never have the prototype set a price, contact a customer, approve a trade-in, or trigger payout.
- Add synthetic cases for agreement, mismatch, missing data, and boundary conditions; test that the prototype cannot mutate the quote or order state.
- Acceptance: reviewers can see why a case was flagged, dismiss it, and record an override. Describe it as rules-based decision support, not trained ML.

### P3 — Consider an ML experiment only if it adds a testable benefit

- First define what a useful prediction is and how it would improve on the deterministic baseline.
- Use a clearly labeled synthetic dataset only for a classroom/portfolio prototype; do not claim real-world accuracy or impact from synthetic results.
- If suitable consented, de-identified examples later become available, define labels and a held-out evaluation before training. Track precision, false-positive rate, review time, and human overrides.
- Acceptance: show a baseline-versus-model comparison and state data limits; otherwise keep ML as a documented future idea.

### P4 — Close engineering and submission evidence gaps

- Add focused automated tests for the Vercel Render-readiness polling success, timeout/unavailable cases, and function-budget boundary.
- [x] Run the existing backend and frontend checks, then record their actual results (117 Node tests, frontend production build, and 2/2 local mocked Playwright projects passed).
- Attach the relevant Codex session exports and evidence for owner-confirmed model/effort metadata.
- Keep real-user validation optional; if collected, use the existing worksheet and report only observed results.

## Verified baselines and current working tree

- `v1.9.2` (`9d4dbbf`) merged into `main` through PR #31; merge commit `d6cc9c2`.
- PR-head CI #106, CodeQL #107, and secret-scan #107 succeeded; Vercel reported successful frontend and email-service deployments for the merge commit.
- Historical `v1.9.2` baseline: local backend workflow suite had 95 passing tests and the frontend production build passed. The mocked cron test did not exercise the readiness polling branch.
- Current working-tree verification (December 12, 2026): 117 Node tests passed; frontend production build passed; the Playwright synthetic buyer/seller walkthrough passed on desktop Chromium and Pixel 5 mobile emulation (2/2, 27.1 seconds), producing six screenshots and an HTML report. The test stubs API calls and blocks external requests; it does not exercise production services or the admin/executive lifecycle.
- A browser-walkthrough CI job is configured but has not run in hosted CI. The earlier localhost timeout describes a previous in-app-browser attempt; the later Playwright run successfully drove a local Vite server in installed Chrome.
- Deployed `v1.9.2` visual checks, real/physical-device PWA installation, admin/executive browser handoffs, cron readiness polling tests, original Codex session exports, and participant validation remain open.
