# El País Opinion Scraper — BrowserStack Parallel Run

- `local-runner.js` — your original script, **completely unchanged**. Run it locally with a launched Chromium instance to validate the flow.
- `browserstack-single.js` — the simplest possible BrowserStack version: one session, `chromium.connect()` instead of `chromium.launch()`, everything else identical to `local-runner.js`. Good for confirming your credentials/connection work before running the full parallel suite.
- `browserstack.capabilities.js` — the 5 sessions used for cross-browser testing.
- `browserstack-runner.js` — the same pipeline (identical selectors, same `translateToEnglish` / `analyzeRepeatedWords` functions, byte-for-byte logic), wrapped so each of the 5 sessions connects to a BrowserStack browser instead of a local one, and all 5 run concurrently via `Promise.all`.

## Setup

```bash
npm install
export BROWSERSTACK_USERNAME=your_username
export BROWSERSTACK_ACCESS_KEY=your_access_key
# or: cp .env.example .env and load it with your process manager / dotenv
```

## Run locally first (unchanged script)

```bash
npm run local
```

## Run on BrowserStack — single session (sanity check)

```bash
npm run browserstack:single
```

## Run on BrowserStack — 5 parallel sessions

```bash
npm run browserstack
```

### The 5 sessions

| # | Session | How it's achieved |
|---|---|---|
| 1 | Desktop Chrome / Windows 11 | `chromium.connect()` to BrowserStack, `browser: 'chrome'` |
| 2 | Desktop Firefox / Windows 10 | `firefox.connect()` to BrowserStack, `browser: 'playwright-firefox'` |
| 3 | Desktop Safari (WebKit) / macOS Sonoma | `webkit.connect()` to BrowserStack, `browser: 'playwright-webkit'` |
| 4 | Mobile Chrome — Pixel 7 (Android) | `chromium.connect()` + Playwright's built-in `devices['Pixel 7']` context emulation |
| 5 | Mobile Safari — iPhone 14 (iOS) | `webkit.connect()` + Playwright's built-in `devices['iPhone 14']` context emulation |

Each session gets its own subfolder under `output/images/<session-label>/` so parallel runs don't overwrite each other's downloaded cover images, and each session reports pass/fail back to the BrowserStack Automate dashboard.

## Why not real physical mobile devices here

BrowserStack's raw Playwright CDP endpoint (`wss://cdp.browserstack.com/playwright`) — the one a plain custom script like this connects to — only accepts `browser: 'chrome' | 'edge' | 'playwright-chromium' | 'playwright-firefox' | 'playwright-webkit'`. That's a desktop browser binary running on a BrowserStack VM.

Testing on *physical* iOS/Android hardware with Playwright is a separate BrowserStack product (real iOS/Android device support), and it requires the BrowserStack Playwright **Test SDK** with a `playwright.config.js` "projects" array run through `npx playwright test` — a different execution model than this single custom script with `Promise.all`.

To keep your script's exact structure and logic intact, sessions 4 and 5 above use BrowserStack's own documented pattern for this scenario: run desktop Chromium/WebKit on BrowserStack, then apply Playwright's built-in mobile device descriptors (`devices['Pixel 7']`, `devices['iPhone 14']`) to the browser context — the same approach shown in BrowserStack's own sample repo. This is "mobile" in the sense of viewport/UA/touch emulation, not physical hardware.

If you specifically need physical-device coverage for grading, say so and I'll build the Test-SDK version (`playwright.config.js` + `npx playwright test`) as an additional variant — it requires restructuring the script into Playwright Test's `test()` format rather than a top-level `runProcess()` function, which is why it's not just a drop-in swap.
