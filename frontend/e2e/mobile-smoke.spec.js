import { test, expect } from '@playwright/test'

test('mobile viewport renders bottom navigation, more menu drawer and risk cases list cleanly', async ({ page }) => {
  const userName = process.env.E2E_USER_USERNAME
  const userPassword = process.env.E2E_USER_PASSWORD
  test.skip(!userName || !userPassword, 'Set E2E_USER_USERNAME and E2E_USER_PASSWORD')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await page.locator('#username').fill(userName)
  await page.locator('#password').fill(userPassword)
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)

  // Bottom navigation bar on mobile (< 760px) exposes "เพิ่มเติม" drawer trigger
  const moreTrigger = page.getByRole('button', { name: /เพิ่มเติม/ })
  await expect(moreTrigger).toBeVisible()
  await moreTrigger.click()

  const moreDialog = page.getByRole('dialog', { name: 'เมนูเพิ่มเติม' })
  await expect(moreDialog).toBeVisible()
  await expect(moreDialog.getByRole('link', { name: /วิดีโอสำรวจ/ })).toBeVisible()
  await moreDialog.getByRole('button', { name: 'ปิดเมนู' }).click()
  await expect(moreDialog).toHaveCount(0)

  // Navigate to Risk Cases via mobile bottom nav and confirm mobile layout renders without horizontal overflow
  await page.getByRole('link', { name: /รายการจุดเสี่ยง/ }).click()
  await expect(page).toHaveURL(/\/risk-cases$/)
  await expect(page.locator('.risk-mobile-view')).toBeVisible()
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'risk cases page scrolls horizontally on mobile').toBeLessThanOrEqual(clientWidth + 1)
})
