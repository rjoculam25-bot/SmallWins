const { test, expect } = require('@playwright/test');

test('opening splash dissolves smoothly into the app', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.launch-splash')).toBeVisible();
  await expect(page.locator('.launch-splash-name')).toHaveText('Small Wins');
  await expect(page.locator('.launch-splash-credit')).toHaveText('Developed by Your Trusted Guy');
  await expect(page.locator('.launch-splash')).toBeHidden({ timeout: 5000 });
  await expect(page.locator('#app')).toBeVisible();
  await page.reload();
  await expect(page.locator('.launch-splash')).toBeVisible();
  await expect(page.locator('.launch-splash-name')).toHaveText('Small Wins');
});

test('PWA manifest and installation metadata are complete', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/apple-touch-icon.png');
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');

  const manifest = await page.evaluate(async () => {
    const response = await fetch('/manifest.json');
    return response.json();
  });
  expect(manifest.name).toBe('Small Wins — Daily Progress Tracker');
  expect(manifest.start_url).toBe('/');
  expect(manifest.scope).toBe('/');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((icon) => icon.sizes === '192x192')).toBe(true);
  expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBe(true);
  expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
});

test('PWA shell remains available after reconnecting from an offline viewport', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app')).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.locator('#auth-screen')).toBeVisible();
});
