import { expect, test } from '@playwright/test';

test.describe('ReliefSwarm end-to-end verification', () => {
  test('full multilingual intake, dispatch, chaos re-plan, role gating, i18n, and 360px layout', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Page loads with seeded network and simulated banner
    await expect(page.getByRole('heading', { name: /ReliefSwarm/i })).toBeVisible();
    await expect(page.getByText(/SIMULATED CHAOS MODE/i)).toBeVisible();

    // 2. Submit all 4 valid multilingual requests + 1 invalid request (no place name)
    const textarea = page.getByLabel(/Relief requests/i);
    const sendBtn = page.getByRole('button', { name: /Send request/i });

    await textarea.fill('మా ఊరిలో నీరు లేదు, 40 మంది ఉన్నారు, ఖమ్మం');
    await sendBtn.click();
    await expect(page.getByText(/#1 Khammam/i)).toBeVisible();

    await textarea.fill(
      'Bhadrachalam hospital lo mandulu kavali, 120 mandi, pregnant women unnaru',
    );
    await sendBtn.click();
    await expect(page.getByText(/#2 Bhadrachalam/i)).toBeVisible();

    await textarea.fill('राजमहेंद्रवरम में बाढ़ में फंसे 25 लोग, बच्चे भी हैं, बोट चाहिए');
    await sendBtn.click();
    await expect(page.getByText(/#3 Rajahmundry/i)).toBeVisible();

    await textarea.fill('Eluru lo 60 mandiki annam kavali');
    await sendBtn.click();
    await expect(page.getByText(/#4 Eluru/i)).toBeVisible();

    // Invalid message with no place name must ask clarifying question, never guess
    await textarea.fill('Need water urgently for 30 people');
    await sendBtn.click();
    await expect(page.getByRole('alert')).toContainText(/Which town/i);

    // 3. "Why this plan?" shows reasoning
    await page
      .getByRole('button', { name: /Why this plan\?/i })
      .first()
      .click();
    await expect(page.getByText(/Intake \(rule-based fallback\)/i).first()).toBeVisible();

    // 4. Chaos simulator: flood a road, break a truck, empty a hub
    await page.getByRole('button', { name: /Flood a road/i }).click();
    await page.getByRole('button', { name: /Break a truck/i }).click();
    await page.getByRole('button', { name: /Empty a warehouse/i }).click();

    // Wait for at least one delivery
    await expect(page.getByText(/Delivered in/i).first()).toBeVisible({ timeout: 25000 });

    // 5. Switch UI language to Telugu and Hindi, then back to English
    const langSelect = page.getByLabel(/Language/i);
    await langSelect.selectOption('te');
    await expect(page.getByRole('heading', { name: /రిలీఫ్‌స్వార్మ్/i })).toBeVisible();
    await langSelect.selectOption('hi');
    await expect(page.getByRole('heading', { name: /रिलीफस्वार्म/i })).toBeVisible();
    await langSelect.selectOption('en');

    // 6. Verify viewer role cannot see admin chaos controls
    await page.getByRole('button', { name: /Role: admin/i }).click();
    await page.getByRole('button', { name: /viewer/i }).click();
    await expect(page.getByRole('button', { name: /Flood a road/i })).toBeHidden();

    // 7. Check 360px mobile viewport has no horizontal overflow
    await page.setViewportSize({ width: 360, height: 740 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    // No fatal console errors from app code (ignore external weather/tile network errors in offline CI)
    const appErrors = consoleErrors.filter(
      (e) => !e.includes('open-meteo') && !e.includes('openstreetmap') && !e.includes('maptiler'),
    );
    expect(appErrors).toEqual([]);
  });
});
