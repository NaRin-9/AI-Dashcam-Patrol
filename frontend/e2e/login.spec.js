import { test, expect } from '@playwright/test'

test('login requires username and password', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /log in|sign in/i }).click()
  await expect(page.getByText('Username is required')).toBeVisible()
  await expect(page.getByText('Password is required')).toBeVisible()
})
