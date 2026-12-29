# Phoneify browser walkthrough

The suite includes desktop and mobile coverage for support chat, pickup scheduling, ID previews, authentication, session expiry, catalog filters, ARIA, admin actions and the buyer/seller walkthrough.

Run backend unit and workflow tests with `npm test` from the repository root. These use Node's built-in test runner with mocked persistence. Jest is not configured.

Run the browser suite with `npm run test:e2e` from `frontend/`. Support tests cover message retry IDs and admin closure, while scheduling tests exercise the duty roster and urgent queue. API responses are synthetic, so live MongoDB transactions and email delivery need separate verification.

One synthetic buyer/seller scenario runs twice: desktop Chromium and Chromium with the Pixel 5 viewport, touch input and mobile user agent. This is browser emulation, not a physical Android or iOS installation test.

From `frontend/`:

```sh
npm ci
npx playwright install chromium
npm run test:e2e
npx playwright show-report coverage/playwright/report
```

To use an existing Chrome installation on Windows instead of downloading Playwright Chromium:

```powershell
$env:PHONEIFY_E2E_CHANNEL = 'chrome'
npm run test:e2e
```

The runner starts its own Vite server on `127.0.0.1:4175`, refuses to reuse another server, and disables `.env` loading through the dedicated test config. Close any unrelated listener on that port before running. Application API URLs are forced to the local test origin. Every API response is supplied by `demo-api.cjs`; unrecognized API routes fail rather than pass through. External browser requests, including fonts/images, are blocked. Service workers are disabled for the scenario.

The test covers:

1. Guest browsing, checked/admin-entered/missing listing evidence, full-image CSS fit, and the purchase login guard.
2. A seeded synthetic customer session, one purchase submission with a fresh delivery address, dashboard confirmation, and sold-out stock presentation.
3. A sell request with explicit screen/body/accessory answers, validation of incomplete answers, an estimated quote, pickup details and review before submission.
4. Exactly one trade-in submission with the reviewed estimate and two pending dashboard entries. The test never marks a trade-in approved or pays anyone.

Each run saves listing-evidence, seller-review and final-dashboard screenshots plus an HTML report under `frontend/coverage/playwright/`, which is already ignored by the repository's `coverage/` rule. Failures also retain a screenshot and Playwright trace. Set `PHONEIFY_E2E_ARTIFACTS` to choose another artifact directory. CI runs both profiles and retains the report as an artifact for seven days.

The demo email uses the reserved `.test` domain. Addresses and the all-zero device identifier are deliberately synthetic. The UI session is seeded in browser storage; this test does not validate OTP delivery, JWT verification, database persistence, emails, real ID verification, admin/executive actions or live deployments. Those require separate checks. The fixture's reservation simulation is not evidence of real backend concurrency; the Node workflow suite covers the existing reservation rules with mocked persistence.
