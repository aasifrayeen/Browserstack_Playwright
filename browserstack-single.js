const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

// Used to get the installed Playwright version on your machine. The same
// needs to be passed to BrowserStack so it can do proper request/response
// mapping if the client and server Playwright versions differ.
const clientPlaywrightVersion = cp
  .execSync('npx playwright --version')
  .toString()
  .trim()
  .split(' ')[1];

// Debug: confirm this actually captured a clean version number like "1.47.2".
// If this prints "undefined" or something with extra text, that's the bug -
// npx likely printed an install prompt/banner before the version line.
console.log('[debug] Detected local Playwright version:', clientPlaywrightVersion);

async function runProcess() {
  let browser;
  const translatedHeaders = [];

  try {
    // --- BrowserStack connection (this is the only structural change from
    // the local version: chromium.connect() instead of chromium.launch()) ---
    const caps = {
      browser: 'playwright-chromium',
      os: 'os x',
      os_version: 'sonoma', // change to 'mojave' or any BrowserStack-supported OS version if you need that specific one
      name: 'El Pais Opinion Scraper - single session',
      build: `ElPais-Opinion-Scraper-${new Date().toISOString().slice(0, 10)}`,
      'browserstack.username': process.env.BROWSERSTACK_USERNAME,
      'browserstack.accessKey': process.env.BROWSERSTACK_ACCESS_KEY,
      'client.playwrightVersion': clientPlaywrightVersion,
      // Pin the server-side driver to the latest 1.x BrowserStack supports,
      // so a slightly-off clientPlaywrightVersion can't cause a protocol
      // mismatch like "expected float, got undefined".
      'browserstack.playwrightVersion': '1.latest',
    };

    if (!caps['browserstack.username'] || !caps['browserstack.accessKey']) {
      throw new Error(
        'Missing BROWSERSTACK_USERNAME / BROWSERSTACK_ACCESS_KEY environment variables.'
      );
    }

    browser = await chromium.connect({
      wsEndpoint: `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(
        JSON.stringify(caps)
      )}`,
    });
    // --- everything below this line is identical to the local script ---

    const context = await browser.newContext();
    const page = await context.newPage();

    // 1. Visit El País
    console.log('Visiting El País...');
    await page.goto('https://elpais.com', { waitUntil: 'load' });

    // 2. Click the Didomi consent popup button first
    const acceptButton = page.locator('#didomi-notice-agree-button');
    await acceptButton.waitFor({ state: 'visible', timeout: 15000 });
    await acceptButton.click();
    console.log('Cookie consent accepted.');

    // 3. Click the "Opinión" link
    const opinionLink = page.getByRole('link', { name: 'Opinión', exact: true }).first();
    await opinionLink.waitFor({ state: 'visible', timeout: 15000 });
    await opinionLink.click();
    console.log('Navigated to Opinión section.');

    // Wait for the articles container to load
    await page.waitForSelector('div.z.z-hi article.c', { timeout: 200000 });

    // Ensure target folder exists (relative path so it works cross-platform)
    const targetDir = path.join(process.cwd(), 'output', 'images', 'single-session');
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // 4. Fetch the first five articles
    const articleElements = page.locator('div.z.z-hi article.c');
    const totalArticles = await articleElements.count();
    const limit = Math.min(totalArticles, 5);

    console.log(`\nFound ${totalArticles} articles. Processing the first ${limit}:\n`);

    for (let i = 0; i < limit; i++) {
      const article = articleElements.nth(i);

      // Extract Spanish Title
      const titleLocator = article.locator('h2.c_t a, h2.c_t');
      const spanishTitle = (await titleLocator.count() > 0)
        ? (await titleLocator.first().textContent()).trim()
        : 'No title found';

      // Extract Content / Description in Spanish
      const descLocator = article.locator('p.c_d');
      const content = (await descLocator.count() > 0)
        ? (await descLocator.first().textContent()).trim()
        : 'No content available';

      // Translate Title to English
      const englishTitle = await translateToEnglish(spanishTitle);
      translatedHeaders.push(englishTitle);

      console.log(`--- Article ${i + 1} ---`);
      console.log(`Spanish Title  : ${spanishTitle}`);
      console.log(`English Header : ${englishTitle}`);
      console.log(`Content        : ${content}`);

      // Extract and Download Cover Image (if available)
      const imgLocator = article.locator('.c_m img');
      if (await imgLocator.count() > 0) {
        let imgUrl = await imgLocator.first().getAttribute('src');

        // Fallback if src is lazy-loaded or empty
        if (!imgUrl || imgUrl.startsWith('data:')) {
          imgUrl = await imgLocator.first().getAttribute('data-src');
        }

        if (imgUrl) {
          try {
            if (imgUrl.startsWith('//')) {
              imgUrl = 'https:' + imgUrl;
            }

            const response = await fetch(imgUrl);
            const buffer = await response.arrayBuffer();
            const fileName = `article_${i + 1}_cover.jpg`;
            const filePath = path.join(targetDir, fileName);

            fs.writeFileSync(filePath, Buffer.from(buffer));
            console.log(`Cover image saved successfully to: ${filePath}`);
          } catch (imgErr) {
            console.log(`Failed to download cover image for article ${i + 1}:`, imgErr.message);
          }
        } else {
          console.log('Cover image URL not found.');
        }
      } else {
        console.log('No cover image available for this article.');
      }
      console.log('\n');
    }
    analyzeRepeatedWords(translatedHeaders);

    // Mark the BrowserStack session as passed
    await page.evaluate(
      _ => {},
      `browserstack_executor: ${JSON.stringify({
        action: 'setSessionStatus',
        arguments: { status: 'passed', reason: 'Pipeline completed successfully' },
      })}`
    );
  } catch (error) {
    console.error('An error occurred during the process:', error);
  } finally {
    if (browser) {
      await browser.close();
      console.log('Browser closed.');
    }
  }
}
runProcess();

async function translateToEnglish(text) {
  if (!text || text === 'No title found') return text;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=es&tl=en&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data && data[0]) {
      return data[0].map(item => item[0]).join('');
    }
    return text;
  } catch (err) {
    console.error('Translation failed:', err.message);
    return text; // Fallback to original text on failure
  }
}

// Helper function to count and print words repeated more than twice
function analyzeRepeatedWords(headers) {
  const wordCounts = {};

  headers.forEach(header => {
    const cleanedText = header.toLowerCase().replace(/[^\w\s]/g, '');
    const words = cleanedText.split(/\s+/).filter(word => word.length > 0);

    words.forEach(word => {
      wordCounts[word] = (wordCounts[word] || 0) + 1;
    });
  });

  console.log('REPEATED words (more than twice) across all translated headers combined:');

  let foundRepeated = false;
  for (const [word, count] of Object.entries(wordCounts)) {
    if (count > 2) {
      console.log(`"${word}": ${count} occurrences`);
      foundRepeated = true;
    }
  }

  if (!foundRepeated) {
    console.log('No words were repeated more than twice across all translated headers combined.');
  }
}
