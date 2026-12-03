import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const route = '/tracernest-benchmark/';
const widths = [320, 375, 390, 425, 480, 768, 1024, 1280, 1440, 1920, 2560];

for (const width of widths) {
  test('render, navigate and fit at ' + width + ' px', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
    await page.setViewportSize({ width, height: width < 900 ? 900 : 1000 });
    await page.goto(route);
    await expect(page.getByRole('heading', { name: 'TracerNest benchmark results' })).toBeVisible();
    await expect(page.getByRole('heading', {name:'Results at a glance'})).toBeVisible();
    if ([390,768,1440].includes(width)) await page.screenshot({path:'docs/screenshots/overview-'+width+'.png'});
    await page.getByRole('button',{name:'View technical details'}).click();
    await expect(page.getByRole('table', { name: 'Benchmark results' })).toBeVisible();
    const assertGeometry = async () => {
      const geometry = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        documentWidth: document.documentElement.scrollWidth,
        clipped: Array.from(document.querySelectorAll<HTMLElement>('.topbar-inner, .topbar-tools, .overview > div, .filters, .chart-panel, .bar-row, .bar-row strong, .release, .card-heading .control'))
          .filter(node => node.getBoundingClientRect().width > 0 && node.scrollWidth > node.clientWidth + 2)
          .map(node => node.className || node.tagName),
        overlapping: Array.from(document.querySelectorAll('.bar-row')).some(row => {
          const elements = Array.from(row.children).map(node => node.getBoundingClientRect());
          return elements.some((rect, index) => elements.slice(index + 1).some(other =>
            Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1 &&
            Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1));
        }),
      }));
      expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewport + 1);
      expect(geometry.clipped).toEqual([]);
      expect(geometry.overlapping).toBeFalsy();
    };
    await assertGeometry();
    if ([390, 768, 1440].includes(width)) {
      await mkdir('docs/screenshots', { recursive: true });
      await page.screenshot({ path: 'docs/screenshots/portal-' + width + '.png', animations: 'disabled' });
      if (width === 390) {
        await page.locator('.section-analytics').scrollIntoViewIfNeeded();
        await page.screenshot({ path: 'docs/screenshots/comparison-390.png', animations: 'disabled' });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
    if (width <= 900) {
      const toggle = page.getByRole('button', { name: 'Open benchmark menu' });
      await toggle.click();
      const menu = page.getByRole('dialog', { name: 'Benchmarks' });
      await expect(menu).toBeVisible();
      const navigation = menu.getByRole('navigation', {name:'Benchmark sections'});
      const scroller = navigation.locator('.nav-scroll');
      await scroller.evaluate(element => { element.scrollTop = element.scrollHeight; });
      expect(await scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      const search = navigation.getByLabel('Filter benchmark categories');
      await expect(search).toBeInViewport();
      expect((await search.boundingBox())!.y + (await search.boundingBox())!.height).toBeLessThan((await scroller.boundingBox())!.y);
      await expect(menu.getByRole('button', { name: 'Close benchmark menu' })).toBeFocused();
      if (width === 390) await page.screenshot({ path: 'docs/screenshots/drawer-390.png', animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();
      await toggle.click();
      await menu.getByRole('button', { name: 'HTTP monitoring overhead' }).click();
      await expect(menu).toBeHidden();
    } else {
      await expect(page.getByRole('complementary').getByRole('navigation', { name: 'Benchmark sections' })).toBeVisible();
      await page.getByRole('complementary').getByRole('button', { name: 'HTTP monitoring overhead' }).click();
    }
    await expect(page.getByRole('heading', { name: 'HTTP monitoring overhead' })).toBeVisible();
    await assertGeometry();
    expect(errors).toEqual([]);
  });
}

test('filter, sort, inspect, download and select an archive', async ({ page }) => {
  await page.goto(route);
  await page.getByRole('button',{name:'View technical details'}).click();
  await expect(page.getByRole('heading', { name: 'TracerNest suite' })).toBeVisible();
  await expect(page.getByLabel('TracerNest benchmark highlights')).toBeVisible();
  const fullOption = await page.getByLabel('Published run').locator('option', { hasText: 'Full' }).first().getAttribute('value');
  if (fullOption !== null) await page.getByLabel('Published run').selectOption(fullOption);
  const sidebar = page.getByRole('complementary');
  await sidebar.getByLabel('Filter benchmark categories').fill('comparison');
  await sidebar.getByRole('button', { name: 'Logger comparison' }).click();
  await sidebar.getByLabel('Filter benchmark categories').fill('');
  const table = page.getByRole('table', { name: 'Benchmark results' });
  await expect(table).toBeVisible();
  await table.getByRole('button', { name: 'Throughput', exact: true }).click();
  await expect(table.getByRole('columnheader', { name: /Throughput/ })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByRole('button', { name: /Show all \d+ measured loggers/ }).click();
  await expect(page.locator('.chart .bar-row')).toHaveCount(12);
  await page.getByLabel('Logger / target').selectOption('pino');
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('searchbox', { name: 'Search results' }).fill('Pino');
  await expect(table.getByRole('button', { name: 'Pino', exact: true })).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(page.locator('.chart .bar-row')).toHaveCount(1);
  await table.getByRole('button', { name: 'Pino', exact: true }).click();
  await expect(page.getByText('Pino JSON, base fields disabled')).toBeVisible();
  await expect(page.getByRole('img', { name: /Measured sample variation/ })).toBeVisible();
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  const json = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download JSON', exact: true }).click();
  expect((await json).suggestedFilename()).toMatch(/\.json$/);
  const standardOption = await page.getByLabel('Published run').locator('option', { hasText: 'Standard' }).first().getAttribute('value');
  if (standardOption !== null) await page.getByLabel('Published run').selectOption(standardOption);
  await expect(page.locator('.release')).toContainText('Standard profile');
  await page.getByRole('button', { name: 'Version regression' }).click();
  await page.getByLabel('Baseline run').selectOption({ index: 1 });
  await expect(page.getByText('Direct comparison unavailable')).toBeVisible();
  await page.getByRole('button', { name: 'Log retention' }).click();
  await expect(page.getByRole('img', { name: /Heap across 5,000-capacity/ })).toBeVisible();
  await table.getByRole('button', { name: /Fifo 5000/i }).first().click();
  await expect(page.getByRole('region', { name: 'TracerNest retention lifecycle' })).toBeVisible();
  await page.goto(route + 'methodology.html');
  await expect(page.getByRole('heading', { name: 'Benchmark methodology' })).toBeVisible();
});

test('invalid report is shown as a recoverable error', async ({ page }) => {
  await page.route('**/benchmarks/latest.json', route => route.fulfill({ json: { schemaVersion: 99 } }));
  await page.goto(route);
  await expect(page.getByRole('alert')).toContainText('Unsupported benchmark report schema');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});


test('shows measured advantages, versioned features and conservative pair verdicts', async ({ page }) => {
  await page.goto(route);
  const peaks = page.getByRole('article', {name:'TracerNest',exact:true});
  const raw = await page.request.get(route + 'benchmarks/latest.json');
  const report = await raw.json() as import('../benchmark/model.mts').Report;
  const rates = report.results.filter(row => row.category === 'logging' && row.target === 'tracernest-logger' && row.status === 'passed')
    .flatMap(row => row.metrics?.operationsPerSecond ? [row.metrics.operationsPerSecond.median] : []);
  const peak = new Intl.NumberFormat('en', {notation:'compact',maximumFractionDigits:1}).format(Math.max(...rates));
  await expect(peaks).toContainText(peak + ' ops/s');
  await expect(page.locator('#overview').getByText(/Pino|Roarr|Winston/)).toHaveCount(0);
  await expect(page.locator('#features')).toHaveCount(0);
  await peaks.getByRole('button', {name:'View TracerNest peak evidence'}).click();
  await expect(page.locator('#samples')).toContainText('TracerNest');
  const advantages = page.locator('#advantages');
  await expect(advantages.getByRole('heading',{name:'Zero direct runtime dependencies'})).toBeVisible();
  await advantages.getByRole('button',{name:'View package evidence'}).click();
  await expect(page.getByRole('heading',{name:/Package footprint/})).toBeVisible();
  await expect(page.locator('#samples')).toContainText('Direct dependencies');
  await page.getByRole('button',{name:'Compare loggers',exact:true}).click();
  await expect(page.getByRole('region',{name:'Pairwise comparison'})).toContainText('Different test configuration');
  await page.getByText('Select libraries to compare',{exact:true}).click();
  await page.getByRole('checkbox',{name:'Pino',exact:true}).check();
  await page.getByRole('checkbox',{name:'Roarr',exact:true}).check();
  await expect(page.getByRole('table',{name:'Benchmark results'}).getByRole('row')).toHaveCount(3);
  await page.getByText('Filter run options',{exact:true}).click();
  await expect(page.getByLabel('Execution environment')).toBeEnabled();
  await page.getByLabel('Benchmark profile').selectOption('quick');
  await expect(page.getByLabel('Published run').locator('option').filter({hasText:'Standard'})).toHaveCount(0);
  await page.locator('#features summary').click();
  await expect(page.locator('#features')).toContainText('✓ Verified');
});

test('shows the startup loader until the initial report is available', async ({ page }) => {
  let release!: () => void;
  const reportGate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/benchmarks/latest.json', async route => {
    await reportGate;
    await route.continue();
  });
  await page.goto(route);
  try {
    await expect(page.getByRole('status').getByText('Loading benchmark results…')).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    await page.screenshot({path:'docs/screenshots/startup-loader.png', animations:'disabled'});
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'Results at a glance' })).toBeVisible();
  await expect(page.locator('.portal-loader')).toBeHidden();
  const header = page.getByRole('navigation', { name: 'Portal links' });
  await header.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { name: 'Logger comparison' })).toBeVisible();
  await header.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'Compare published runs' })).toBeVisible();
});

test('startup loader provides recovery when the portal script fails', async ({ page }) => {
  await page.route('**/assets/index-*.js', route => route.abort());
  await page.goto(route);
  await expect(page.getByRole('status')).toContainText('The benchmark portal could not start.');
  await expect(page.getByRole('link', {name: 'Reload benchmarks'})).toBeVisible();
});
