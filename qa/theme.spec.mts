import { expect, test } from '@playwright/test';

const base = '/tracernest-benchmark/';
test('system tracks the OS and explicit choices persist across every route', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(base);
  const root = page.locator('html');
  const selector = page.getByRole('group', { name: 'Color theme' });
  const theme = (name: string) => selector.getByRole('button', { name });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(theme('System theme')).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await theme('Dark theme').click();
  for (const path of ['methodology.html', 'results.html', 'install.html', '']) {
    await page.goto(base + path);
    await expect(theme('Dark theme')).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveAttribute('data-theme', 'dark');
    expect(await root.evaluate(el => getComputedStyle(el).colorScheme)).toBe('dark');
    const logo = page.locator('header img.brand-logo');
    expect(await logo.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.getByRole('heading', { name: 'Results at a glance' })).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.screenshot({ path: 'docs/screenshots/dark-' + width + '.png', animations: 'disabled' });
  }
  await theme('Light theme').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await theme('System theme').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
});

test('methodology navigation works on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + 'methodology.html');
  const nav = page.getByRole('navigation', { name: 'Portal links', exact: true });
  await expect(nav.getByRole('link', { name: 'Methodology' })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'docs/screenshots/methodology-1440.png', animations: 'disabled' });
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Reproduce a run' }).click();
  await expect(page).toHaveURL(/#reproduction$/);
  await expect(page.getByRole('heading', { name: 'Reproduce a run' })).toBeInViewport();
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Latest raw report' })).toBeVisible();
  await footer.screenshot({ path: 'docs/screenshots/site-footer.png', animations: 'disabled' });
  await nav.getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { name: 'Logger comparison', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(base + 'methodology.html');
  await expect(nav).toBeHidden();
  await page.locator('.mobile-page-menu summary').click();
  const mobileNav = page.getByRole('navigation', { name: 'Mobile portal links' });
  await expect(mobileNav).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: 'docs/screenshots/methodology-320.png', animations: 'disabled' });
  await mobileNav.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'Compare published runs' })).toBeVisible();
});
