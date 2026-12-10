import { expect, test } from '@playwright/test';

test('submit Telugu request, dispatch truck, flood road, see re-route and delivery', async ({
  page,
}) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /ReliefSwarm/i })).toBeVisible();

  const textarea = page.getByLabel(/Relief requests/i);
  await textarea.fill('మా ఊరిలో నీరు లేదు, 40 మంది ఉన్నారు, ఖమ్మం');
  await page.getByRole('button', { name: /Send request/i }).click();

  await expect(page.getByText(/#1 Khammam/i)).toBeVisible();
  await expect(page.getByText(/En route with V/i)).toBeVisible();

  await page.getByRole('button', { name: /Flood a road/i }).click();

  await expect(page.locator('text=mid-trip re-plans').locator('..').locator('b')).not.toHaveText(
    '0',
    {
      timeout: 5000,
    },
  );

  await expect(page.getByText(/Delivered in/i)).toBeVisible({ timeout: 20000 });
});

