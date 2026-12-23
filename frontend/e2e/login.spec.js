import { test, expect } from '@playwright/test'

test('login requires username and password', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page.getByText('กรุณากรอกชื่อผู้ใช้งาน')).toBeVisible()
  await expect(page.getByText('กรุณากรอกรหัสผ่าน')).toBeVisible()
})
