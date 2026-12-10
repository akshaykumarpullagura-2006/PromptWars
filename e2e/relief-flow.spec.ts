import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('ReliefSwarm end-to-end & accessibility verification', () => {
  test('demo mode, multilingual intake, flood re-route, breakdown, text view, and axe-core scan', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Page loads in demo mode with seeded network and simulated banner
    await expect(page.getByRole('heading', { name: /ReliefSwarm/i })).toBeVisible();
    await expect(page.getByText(/SIMULATED CHAOS MODE/i)).toBeVisible();

    // 2. Open "How it works" modal and close it
    await page.getByRole('button', { name: /How it works/i }).click();
    await expect(page.getByRole('heading', { name: /How ReliefSwarm Works/i })).toBeVisible();
    await page.getByRole('button', { name: /Close How it works dialog/i }).click();

    // 3. Submit multilingual requests + 1 invalid request (no place name)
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

    await textarea.fill('Need water urgently for 30 people');
    await sendBtn.click();
    await expect(page.getByRole('alert')).toContainText(/Which town/i);

    // 4. "Why this plan?" shows reasoning
    await page
      .getByRole('button', { name: /Why this plan\?/i })
      .first()
      .click();
    await expect(page.getByText(/Intake \(rule-based fallback\)/i).first()).toBeVisible();

    // 5. Chaos simulator: flood a road, break a truck, empty a hub
    await page.getByRole('button', { name: /Flood a road/i }).click();
    await page.getByRole('button', { name: /Break a truck/i }).click();
    await page.getByRole('button', { name: /Empty a warehouse/i }).click();

    await expect(page.getByText(/Delivered in/i).first()).toBeVisible({ timeout: 25000 });

    // 6. Toggle accessible Text View for screen readers
    await page.getByRole('button', { name: /Text view/i }).click();
    await expect(page.getByRole('heading', { name: /Network Text View/i })).toBeVisible();

    // 7. Run axe-core WCAG accessibility scan at 1440px (Text View)
    const axeDesktop = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeDesktop.violations).toEqual([]);

    // 8. Switch UI language to Telugu and Hindi, then back to English
    const langSelect = page.getByLabel(/Language/i);
    await langSelect.selectOption('te');
    await expect(page.getByRole('heading', { name: /రిలీఫ్‌స్వార్మ్/i })).toBeVisible();
    await langSelect.selectOption('hi');
    await expect(page.getByRole('heading', { name: /रिलीफस्वार्म/i })).toBeVisible();
    await langSelect.selectOption('en');

    // 9. Verify viewer role cannot see admin chaos controls
    await page.getByRole('button', { name: /Role: admin/i }).click();
    await page.getByRole('button', { name: /viewer/i }).click();
    await expect(page.getByRole('button', { name: /Flood a road/i })).toBeHidden();

    // 10. Check 360px mobile viewport has no horizontal overflow
    await page.setViewportSize({ width: 360, height: 740 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    const appErrors = consoleErrors.filter(
      (e) => !e.includes('open-meteo') && !e.includes('openstreetmap') && !e.includes('maptiler'),
    );
    expect(appErrors).toEqual([]);
  });
});
