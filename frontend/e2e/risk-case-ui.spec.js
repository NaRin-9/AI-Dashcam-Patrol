import { test, expect } from '@playwright/test'

// Browser workflow with a controlled API fixture. The backend integration suite
// separately verifies persistence, authorization, and photo storage.
test('user resolves a case with photo and admin approves it', async ({ page }) => {
  const id = 'E2E-CASE-1'
  const user = { id: 'e2e-user', username: 'e2e-user', role: 'user' }
  const admin = { id: 'e2e-admin', username: 'e2e-admin', role: 'admin' }
  let currentUser = user
  let riskCase = {
    id, poleId: 'E2E-POLE', riskLevel: 'near', status: 'open',
    capturedAt: new Date().toISOString(), confirmedLocation: [100.5, 13.75],
    hasFrame: false, hasResolutionPhoto: false,
  }
  await page.route('**/api/auth/refresh', route => route.fulfill({ json: { accessToken: 'e2e-token', user: currentUser } }))
  await page.route('**/api/users/me', route => route.fulfill({ json: currentUser }))
  await page.route('**/api/risk-cases', route => route.fulfill({ json: { cases: [riskCase] } }))
  await page.route(`**/api/risk-cases/${id}/status`, async route => {
    const request = route.request()
    const resolved = request.headers()['content-type']?.includes('multipart/form-data')
    riskCase = { ...riskCase, status: resolved ? 'resolved' : 'in_progress', reviewStatus: resolved ? 'pending' : null, hasResolutionPhoto: resolved }
    await route.fulfill({ json: { status: riskCase.status, reviewStatus: riskCase.reviewStatus, hasResolutionPhoto: riskCase.hasResolutionPhoto } })
  })
  await page.route(`**/api/risk-cases/${id}/review`, async route => {
    riskCase = { ...riskCase, reviewStatus: route.request().postDataJSON().decision }
    await route.fulfill({ json: { reviewStatus: riskCase.reviewStatus } })
  })
  await page.route(`**/api/risk-cases/${id}/resolution-photo`, route => route.fulfill({ status: 200, contentType: 'image/png', body: png }))

  await page.goto(`/risk-cases?case=${id}`)
  const dialog = page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'เริ่มดำเนินการ' }).click()
  await expect(dialog.getByText('กำลังดำเนินการ')).toBeVisible()
  await dialog.locator('#risk-resolution-camera').setInputFiles({ name: 'evidence.png', mimeType: 'image/png', buffer: png })
  await dialog.getByRole('button', { name: 'ดำเนินการแล้ว' }).click()
  await expect(dialog.getByText('รอตรวจรับงาน')).toBeVisible()

  currentUser = admin
  await page.goto(`/case-reviews?case=${id}`)
  const review = page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
  await expect(review).toBeVisible()
  await review.getByRole('button', { name: 'ตรวจรับงาน' }).click()
  await expect(review.getByText('เสร็จสิ้น (ตรวจรับแล้ว)')).toBeVisible()

  currentUser = user
  await page.goto(`/risk-cases?case=${id}`)
  await expect(page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' }).getByText('เสร็จสิ้น (ตรวจรับแล้ว)')).toBeVisible()
})

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l90AAAAASUVORK5CYII=', 'base64')

test('E2E-15 admin sends a resolved case back for rework', async ({ page }) => {
  const id = 'E2E-REWORK-1'
  const admin = { id: 'review-admin', username: 'review-admin', role: 'admin' }
  let riskCase = {
    id, poleId: 'POLE-REWORK', riskLevel: 'near', status: 'resolved', reviewStatus: 'pending',
    capturedAt: new Date().toISOString(), confirmedLocation: [100.5, 13.75], hasFrame: false,
  }
  await page.route('**/api/auth/refresh', route => route.fulfill({ json: { accessToken: 'e2e-token', user: admin } }))
  await page.route('**/api/users/me', route => route.fulfill({ json: admin }))
  await page.route('**/api/risk-cases', route => route.fulfill({ json: { cases: [riskCase] } }))
  await page.route(`**/api/risk-cases/${id}/review`, async route => {
    const payload = route.request().postDataJSON()
    expect(payload).toMatchObject({ decision: 'rework', note: 'กรุณาตรวจพื้นที่อีกครั้ง' })
    riskCase = { ...riskCase, status: 'in_progress', reviewStatus: 'rework', reviewNote: payload.note }
    await route.fulfill({ json: { reviewStatus: 'rework' } })
  })

  await page.goto(`/case-reviews?case=${id}`)
  const dialog = page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'ส่งกลับแก้ไข' }).click()
  await expect(dialog.getByRole('alert')).toContainText('กรุณาระบุเหตุผลที่ส่งกลับแก้ไข')
  await dialog.locator('#case-review-note').fill('กรุณาตรวจพื้นที่อีกครั้ง')
  await dialog.getByRole('button', { name: 'ส่งกลับแก้ไข' }).click()
  await expect(dialog.getByText('ส่งกลับแก้ไข', { exact: true }).first()).toBeVisible()
  await expect(dialog.getByText('กรุณาตรวจพื้นที่อีกครั้ง')).toBeVisible()
})
