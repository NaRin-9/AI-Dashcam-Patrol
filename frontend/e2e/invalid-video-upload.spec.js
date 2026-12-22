import { test, expect } from '@playwright/test'

test('E2E-08 rejects unsupported and invalid video files before upload', async ({ page }) => {
  const user = { id: 'invalid-upload-user', username: 'invalid-upload-user', role: 'user' }
  let uploads = 0
  await page.route('**/api/auth/refresh', route => route.fulfill({ json: { accessToken: 'test-token', user } }))
  await page.route('**/api/users/me', route => route.fulfill({ json: user }))
  await page.route('**/api/videos', route => {
    if (route.request().method() === 'POST') {
      uploads += 1
      return route.fulfill({ status: 500, json: { error: 'unexpected upload' } })
    }
    return route.fulfill({ json: { videos: [] } })
  })

  await page.goto('/my-videos')
  await page.getByRole('button', { name: 'อัปโหลดวิดีโอ' }).click()
  const input = page.getByLabel('เลือกไฟล์วิดีโอ')

  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a video') })
  await expect(page.getByText('ไฟล์ไม่รองรับ: notes.txt')).toBeVisible()
  await expect(page.getByRole('button', { name: /เริ่มอัปโหลด/ })).toHaveCount(0)

  await input.setInputFiles({ name: 'fake.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not an mp4 container') })
  await expect(page.getByText('ไฟล์ไม่รองรับ: fake.mp4')).toBeVisible()
  await expect(page.getByRole('button', { name: /เริ่มอัปโหลด/ })).toHaveCount(0)
  expect(uploads).toBe(0)
})
