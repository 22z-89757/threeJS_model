import { chromium } from 'playwright-core';

export async function launch() {
  const options = { headless: true, args: ['--enable-unsafe-swiftshader'] };
  if (process.env.MODEL_BROWSER) return chromium.launch({ ...options, executablePath: process.env.MODEL_BROWSER });
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launch({ ...options, channel });
    } catch (error) {
      if (!channel) throw new Error('Install Chrome or Edge, or set MODEL_BROWSER to a Chromium executable.', { cause: error });
    }
  }
}

// Use the embedded GLB with networking disabled, including for intermediate stages.
export async function render(html) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.setContent(html.replace('<body>', '<body class="capture">'));
    await page.waitForSelector('main[data-ready]', { state: 'attached' });
    const failure = await page.locator('#status').textContent();
    if (failure || errors.length) throw new Error([failure, ...errors].join(' '));
    const pictures = {};
    const buttons = page.locator('button[data-view]');
    for (const button of await buttons.all()) {
      const name = await button.getAttribute('data-view');
      await button.evaluate(node => node.click());
      pictures[name] = await page.locator('canvas').screenshot();
    }
    if (!pictures.angle || Object.keys(pictures).length !== 6 || errors.length) {
      throw new Error('Incomplete multi-view render. ' + errors.join(' '));
    }
    return pictures;
  } finally {
    await browser.close();
  }
}
