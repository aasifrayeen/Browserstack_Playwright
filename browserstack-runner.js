/**
 * browserstack-runner.js
 *
 * Runs the SAME pipeline as local-runner.js (unchanged selectors/logic),
 * but each of the 5 sessions connects to a BrowserStack browser instead
 * of launching one locally, and they all run concurrently via Promise.all.
 *
 * Requires:
 *   BROWSERSTACK_USERNAME / BROWSERSTACK_ACCESS_KEY set as env vars
 *   npm i playwright
 *
 * Run: node browserstack-runner.js
 */

const { chromium, firefox, webkit, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { sessions } = require('./browserstack.capabilities');

const BROWSER_TYPES = { chromium, firefox, webkit };

// --- unchanged helper functions from the original script -----------------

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

function analyzeRepeatedWords(headers, tag) {
  const wordCounts = {};

  headers.forEach(header => {
    const cleanedText = header.toLowerCase().replace(/[^\w\s]/g, '');
    const words = cleanedText.split(/\s+/).filter(word => word.length > 0);

    words.forEach(word => {
      wordCounts[word] = (wordCounts[word] || 0) + 1;
    });
  });

  console.log(`${tag} REPEATED words (more than twice) across all translated headers combined:`);

  let foundRepeated = false;
  for (const [word, count] of Object.entries(wordCounts)) {
    if (count > 2) {
      console.log(`${tag} "${word}": ${count} occurrences`);
      foundRepeated = true;
    }
  }

  if (!foundRepeated) {
    console.log(`${tag} No words were repeated more than twice across all translated headers combined.`);
  }
}

// --- BrowserStack connection helper ---------------------------------------

async function connectToBrowserStack(session) {
  const browserType = BROWSER_TYPES[session.connectWith];
  const wsEndpoint =
    'wss://cdp.browserstack.com/playwright?caps=' +
    encodeURIComponent(JSON.stringify(session.caps));

  const browser = await browserType.connect({ wsEndpoint });
  return browser;
}

// --- the pipeline, same steps/selectors as local-runner.js, parameterized -

async function runProcess(session) {
  const tag = `[${session.label}]`;
  let browser;
  const translatedHeaders = [];

  try {
    console.log(`${tag} Connecting to BrowserStack...`);
    browser = await connectToBrowserStack(session);

    const contextOptions = session.device ? { ...devices[session.device] } : {};
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();

    // 1. Visit El País
    console.log(`${tag} Visiting El País...`);
    await page.goto('https://elpais.com', { waitUntil: 'load' });

    // 2. Click the Didomi consent popup button first
    const acceptButton = page.locator('#didomi-notice-agree-button');
    await acceptButton.waitFor({ state: 'visible', timeout: 150000 });
    await acceptButton.click();
    console.log(`${tag} Cookie consent accepted.`);

    // 3. Click the "Opinión" link
    const opinionLink = page.getByRole('link', { name: 'Opinión', exact: true }).first();
    await opinionLink.waitFor({ state: 'visible', timeout: 150000 });
    await opinionLink.click();
    console.log(`${tag} Navigated to Opinión section.`);

    // Wait for the articles container to load
    await page.waitForSelector('div.z.z-hi article.c', { timeout: 200000 });

    // Ensure target folder exists - one subfolder per session so parallel
    // threads don't overwrite each other's images.
    const targetDir = path.join(process.cwd(), 'output', 'images', session.label);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // 4. Fetch the first five articles
    const articleElements = page.locator('div.z.z-hi article.c');
    const totalArticles = await articleElements.count();
    const limit = Math.min(totalArticles, 5);

    console.log(`${tag} Found ${totalArticles} articles. Processing the first ${limit}:`);

    for (let i = 0; i < limit; i++) {
      const article = articleElements.nth(i);

      const titleLocator = article.locator('h2.c_t a, h2.c_t');
      const spanishTitle = (await titleLocator.count() > 0)
        ? (await titleLocator.first().textContent()).trim()
        : 'No title found';

      const descLocator = article.locator('p.c_d');
      const content = (await descLocator.count() > 0)
        ? (await descLocator.first().textContent()).trim()
        : 'No content available';

      const englishTitle = await translateToEnglish(spanishTitle);
      translatedHeaders.push(englishTitle);

      console.log(`${tag} --- Article ${i + 1} ---`);
      console.log(`${tag} Spanish Title  : ${spanishTitle}`);
      console.log(`${tag} English Header : ${englishTitle}`);
      console.log(`${tag} Content        : ${content}`);

      const imgLocator = article.locator('.c_m img');
      if (await imgLocator.count() > 0) {
        let imgUrl = await imgLocator.first().getAttribute('src');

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
            console.log(`${tag} Cover image saved successfully to: ${filePath}`);
          } catch (imgErr) {
            console.log(`${tag} Failed to download cover image for article ${i + 1}:`, imgErr.message);
          }
        } else {
          console.log(`${tag} Cover image URL not found.`);
        }
      } else {
        console.log(`${tag} No cover image available for this article.`);
      }
    }

    analyzeRepeatedWords(translatedHeaders, tag);

    // Mark the BrowserStack session as "passed" so it shows correctly in
    // the Automate dashboard.
    await page.evaluate(
      _ => {},
      `browserstack_executor: ${JSON.stringify({
        action: 'setSessionStatus',
        arguments: { status: 'passed', reason: 'Pipeline completed successfully' },
      })}`
    );

    return { label: session.label, ok: true, translatedHeaders };
  } catch (error) {
    console.error(`${tag} An error occurred during the process:`, error.message);
    try {
      const page = (await browser?.contexts()[0]?.pages()[0]) || null;
      if (page) {
        await page.evaluate(
          _ => {},
          `browserstack_executor: ${JSON.stringify({
            action: 'setSessionStatus',
            arguments: { status: 'failed', reason: error.message.slice(0, 250) },
          })}`
        );
      }
    } catch (_) {
      /* ignore secondary failure while marking status */
    }
    return { label: session.label, ok: false, error: error.message };
  } finally {
    if (browser) {
      await browser.close();
      console.log(`${tag} Browser closed.`);
    }
  }
}

// --- run all 5 sessions in parallel ---------------------------------------

async function main() {
  if (!process.env.BROWSERSTACK_USERNAME || !process.env.BROWSERSTACK_ACCESS_KEY) {
    console.error(
      'Missing BROWSERSTACK_USERNAME / BROWSERSTACK_ACCESS_KEY environment variables.'
    );
    process.exit(1);
  }

  console.log(`Launching ${sessions.length} parallel BrowserStack sessions...\n`);

  const results = await Promise.all(sessions.map(runProcess));

  console.log('\n===== BrowserStack Parallel Run Summary =====');
  for (const r of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.label}${r.ok ? '' : ` - ${r.error}`}`);
  }

  process.exit(results.some(r => !r.ok) ? 1 : 0);
}

main();
