/**
 * browserstack.capabilities.js
 *
 * 5 sessions used for the parallel cross-browser run, via BrowserStack's
 * raw Playwright CDP endpoint (wss://cdp.browserstack.com/playwright).
 *
 * That endpoint supports these `browser` values only:
 *   'chrome' | 'edge' | 'playwright-chromium' | 'playwright-firefox' | 'playwright-webkit'
 * (BrowserStack docs: https://www.browserstack.com/docs/automate/playwright/set-browser-options)
 *
 * True *real* mobile devices (physical phones) for raw-script Playwright
 * currently require BrowserStack's Playwright Test SDK + playwright.config.js
 * project setup, which is a different execution model than this script.
 * The officially documented way to cover "mobile" with a plain CDP-connect
 * script like this one is to run BrowserStack's desktop Chromium/WebKit and
 * emulate the device with Playwright's built-in device descriptors
 * (BrowserStack's own sample does exactly this for Pixel 5 - see
 * https://github.com/browserstack/playwright-browserstack/blob/master/sample_test_on_Pixel.js).
 * That's the approach used below for the two "mobile" entries.
 */

const cp = require('child_process');

// BrowserStack asks for the *local* Playwright version so it can match
// request/response formats correctly.
const clientPlaywrightVersion = cp
  .execSync('npx playwright --version')
  .toString()
  .trim()
  .split(' ')[1];

const BUILD_NAME = `ElPais-Opinion-Scraper-${new Date().toISOString().slice(0, 10)}`;

function baseCaps(name) {
  return {
    name,
    build: BUILD_NAME,
    'browserstack.username': process.env.BROWSERSTACK_USERNAME,
    'browserstack.accessKey': process.env.BROWSERSTACK_ACCESS_KEY,
    'client.playwrightVersion': clientPlaywrightVersion,
  };
}

// Each entry: which Playwright BrowserType to use to .connect(), the caps
// to send, and (for the emulated-mobile entries) a device descriptor name
// from Playwright's built-in `devices` list to apply via newContext().
const sessions = [
  {
    label: 'Windows11_Chrome',
    connectWith: 'chromium',
    device: null,
    caps: {
      ...baseCaps('Desktop Chrome / Windows 11'),
      browser: 'chrome',
      os: 'windows',
      os_version: '11',
    },
  },
  {
    label: 'Windows10_Firefox',
    connectWith: 'firefox',
    device: null,
    caps: {
      ...baseCaps('Desktop Firefox / Windows 10'),
      browser: 'playwright-firefox',
      os: 'windows',
      os_version: '10',
    },
  },
  {
    label: 'macOS_Sonoma_Safari',
    connectWith: 'webkit',
    device: null,
    caps: {
      ...baseCaps('Desktop Safari (WebKit) / macOS Sonoma'),
      browser: 'playwright-webkit',
      os: 'osx',
      os_version: 'sonoma',
    },
  },
  {
    label: 'Mobile_Android_Chrome_Pixel7',
    connectWith: 'chromium',
    device: 'Pixel 7',
    caps: {
      ...baseCaps('Chrome emulated as Pixel 7 (Android)'),
      browser: 'playwright-chromium',
      os: 'windows',
      os_version: '11',
    },
  },
  {
    label: 'Mobile_iOS_Safari_iPhone14',
    connectWith: 'webkit',
    device: 'iPhone 14',
    caps: {
      ...baseCaps('Safari (WebKit) emulated as iPhone 14 (iOS)'),
      browser: 'playwright-webkit',
      os: 'osx',
      os_version: 'sonoma',
    },
  },
];

module.exports = { sessions };
