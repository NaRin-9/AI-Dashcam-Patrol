import { test, expect } from '@playwright/test'

test('E2E-16 searches videos and filters risk cases', async ({ page }) => {
  const user = { id: 'search-user', username: 'search-user', role: 'user' }
  const now = new Date().toISOString()
  const videos = [
    { id: 'video-1', name: 'north.mp4', sizeBytes: 20, status: 'queued', createdAt: now, uploadedBy: user.id },
    { id: 'video-2', name: 'south.mp4', sizeBytes: 20, status: 'queued', createdAt: now, uploadedBy: user.id },
  ]
  const cases = [
    { id: 'CASE-NEAR', poleId: 'POLE-N', riskLevel: 'near', status: 'open', capturedAt: now, confirmedLocation: [100.5, 13.75] },
    { id: 'CASE-TOUCHING', poleId: 'POLE-T', riskLevel: 'touching', status: 'open', capturedAt: now, confirmedLocation: [100.6, 13.76] },
  ]
  await page.route('**/api/auth/refresh', route => route.fulfill({ json: { accessToken: 'e2e-token', user } }))
  await page.route('**/api/users/me', route => route.fulfill({ json: user }))
  await page.route('**/api/videos', route => route.fulfill({ json: { videos } }))
  await page.route('**/api/risk-cases', route => route.fulfill({ json: { cases } }))

  await page.goto('/my-videos')
  await expect(page.getByText('north.mp4')).toBeVisible()
  await expect(page.getByText('south.mp4')).toBeVisible()
  await page.getByRole('searchbox', { name: 'ค้นหาวิดีโอ' }).fill('north')
  await expect(page.getByText('north.mp4')).toBeVisible()
  await expect(page.getByText('south.mp4')).toHaveCount(0)

  await page.goto('/risk-cases')
  await expect(page.getByText('CASE-NEAR')).toBeVisible()
  await expect(page.getByText('CASE-TOUCHING')).toBeVisible()
  await page.getByRole('button', { name: 'ตัวกรองรายการจุดเสี่ยง' }).click()
  await page.getByRole('checkbox', { name: 'ใกล้แนวสายไฟ' }).check()
  await page.getByRole('button', { name: 'ใช้ตัวกรอง' }).click()
  await expect(page.getByText('CASE-NEAR')).toBeVisible()
  await expect(page.getByText('CASE-TOUCHING')).toHaveCount(0)
})
