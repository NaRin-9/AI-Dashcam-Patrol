import { test, expect } from '@playwright/test'

for (const role of ['user', 'admin']) {
test(`uploads a video, finds it, and sees duplicate warning (${role})`, async ({ page }) => {
  const username = process.env[`E2E_${role.toUpperCase()}_USERNAME`]
  const password = process.env[`E2E_${role.toUpperCase()}_PASSWORD`]
  test.skip(!username || !password, `Set E2E_${role.toUpperCase()}_USERNAME and PASSWORD and start the backend`)

  await page.goto('/login')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const login = await loginResponse
  expect(login.status(), `E2E_${role.toUpperCase()}_* must log in to the backend used by Vite`).toBe(200)
  const { accessToken, user } = await login.json()
  expect(user.role, `E2E_${role.toUpperCase()}_* must belong to a ${role} account`).toBe(role)
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/my-videos')

  const name = `e2e-${Date.now()}.mp4`
  const header = Buffer.from([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0, 105, 115, 111, 109])
  const file = { name, mimeType: 'video/mp4', buffer: Buffer.concat([header, Buffer.from(name)]) }
  const openUpload = () => page.getByRole('button', { name: 'อัปโหลดวิดีโอ' }).click()
  const selectFile = () => page.getByLabel('เลือกไฟล์วิดีโอ').setInputFiles(file)

  await openUpload()
  await selectFile()
  let videoId
  try {
    const uploadResponse = page.waitForResponse(response => response.url().endsWith('/api/videos') && response.request().method() === 'POST')
    await page.getByRole('button', { name: /เริ่มอัปโหลด/ }).click()
    const uploaded = await uploadResponse
    expect(uploaded.status()).toBe(201)
    videoId = (await uploaded.json()).id
    await expect(page.getByText('อัปโหลดแล้ว · รอประมวลผล')).toBeVisible()
    await page.getByRole('button', { name: 'เสร็จสิ้น' }).click()
    const row = page.locator('.my-videos-list li').filter({ hasText: name })
    await expect(row).toBeVisible()

    await openUpload()
    await selectFile()
    const duplicateResponse = page.waitForResponse(response => response.url().endsWith('/api/videos') && response.request().method() === 'POST')
    await page.getByRole('button', { name: /เริ่มอัปโหลด/ }).click()
    expect((await duplicateResponse).status()).toBe(409)
    await expect(page.getByRole('heading', { name: 'ไฟล์วิดีโอซ้ำ' })).toBeVisible()
  } finally {
    if (videoId) {
      await page.request.delete(`/api/videos/${videoId}`, { headers: { Authorization: `Bearer ${accessToken}` } })
    }
  }
})
}
