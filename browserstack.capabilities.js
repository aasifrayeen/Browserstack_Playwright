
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
