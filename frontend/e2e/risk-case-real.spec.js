import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { test, expect } from '@playwright/test'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l90AAAAASUVORK5CYII=', 'base64')
const defaultUploadDir = fileURLToPath(new URL('../../backend/data/videos', import.meta.url))

async function login(page, username, password, role) {
  await page.goto('/login')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  const response = page.waitForResponse(result => result.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const result = await response
  expect(result.status()).toBe(200)
  expect((await result.json()).user.role).toBe(role)
}

for (const rework of [false, true]) {
test(rework
  ? 'E2E-15 admin returns work and user resubmits photo through backend'
  : 'E2E-12/13/14 user starts work, submits photo, and admin approves through backend', async ({ page, browser }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  const userName = process.env.E2E_USER_USERNAME
  const userPassword = process.env.E2E_USER_PASSWORD
  const adminName = process.env.E2E_ADMIN_USERNAME
  const adminPassword = process.env.E2E_ADMIN_PASSWORD
  test.skip(!dsn || !userName || !userPassword || !adminName || !adminPassword, 'Set E2E_DATABASE_DSN and E2E_USER_*/E2E_ADMIN_*')
  expect(new URL(dsn).pathname, 'Use the dedicated dashcam_patrol_test database').toBe('/dashcam_patrol_test')

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()
  let videoId, detectionId, caseId, photoKey
  const code = `E2E-${randomUUID().slice(0, 12)}`
  try {
    const accounts = await db.query(`SELECT u.id,r.name AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=ANY($1)`, [[userName, adminName]])
    const owner = accounts.rows.find(row => row.role === 'user')
    const admin = accounts.rows.find(row => row.role === 'admin')
    expect(owner, 'E2E_USER_USERNAME must exist in the test database').toBeTruthy()
    expect(admin, 'E2E_ADMIN_USERNAME must exist in the test database').toBeTruthy()
    const key = `e2e-case-${randomUUID()}.mp4`
    videoId = (await db.query(`INSERT INTO video_uploads(uploaded_by,original_name,storage_key,size_bytes,status) VALUES($1,$2,$3,20,'processed') RETURNING id`, [owner.id, key, key])).rows[0].id
    caseId = (await db.query(`INSERT INTO risk_cases(case_code,latitude,longitude,risk_level,status) VALUES($1,13.75,100.5,'near','open') RETURNING id`, [code])).rows[0].id
    detectionId = (await db.query(`INSERT INTO detections(video_id,risk_case_id,frame_offset_ms,risk_level,camera_latitude,camera_longitude) VALUES($1,$2,1000,'near',13.75,100.5) RETURNING id`, [videoId, caseId])).rows[0].id
    await db.query(`INSERT INTO detection_reviews(detection_id,reviewed_by,decision,reviewed_at) VALUES($1,$2,'confirmed',NOW())`, [detectionId, admin.id])

    await login(page, userName, userPassword, 'user')
    await page.goto(`/risk-cases?case=${code}`)
    const details = page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
    await expect(details).toBeVisible()
    await details.getByRole('button', { name: 'เริ่มดำเนินการ' }).click()
    await expect(details.getByText('กำลังดำเนินการ')).toBeVisible()
    const started = (await db.query(`SELECT status,status_updated_by FROM risk_cases WHERE id=$1`, [caseId])).rows[0]
    expect(started).toMatchObject({ status: 'in_progress', status_updated_by: owner.id })
    await details.locator('#risk-resolution-camera').setInputFiles({ name: 'evidence.png', mimeType: 'image/png', buffer: png })
    await details.locator('#risk-resolution-note').fill('แก้ไขจุดเสี่ยงแล้ว')
    await details.getByRole('button', { name: 'ส่งตรวจรับงาน' }).click()
    await expect(details.getByText('รอตรวจรับงาน')).toBeVisible()
    const submitted = await db.query(`SELECT status,review_status,resolution_image_key FROM risk_cases WHERE id=$1`, [caseId])
    expect(submitted.rows[0]).toMatchObject({ status: 'resolved', review_status: 'pending' })
    photoKey = submitted.rows[0].resolution_image_key
    expect(photoKey).toBeTruthy()
    await expect(details.getByAltText(`ภาพหลังดำเนินงานของเคส ${code}`)).toBeVisible()
    await expect.poll(() => details.getByAltText(`ภาพหลังดำเนินงานของเคส ${code}`).evaluate(image => image.naturalWidth)).toBeGreaterThan(0)

    const adminPage = await browser.newPage()
    try {
      await login(adminPage, adminName, adminPassword, 'admin')
      await adminPage.goto(`/case-reviews?case=${code}`)
      const review = adminPage.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
      await expect(review).toBeVisible()
      if (rework) {
        await review.locator('#case-review-note').fill('กรุณาถ่ายภาพใหม่')
        await review.getByRole('button', { name: 'ส่งกลับแก้ไข' }).click()
        // The text 'ส่งกลับแก้ไข' also matches the button itself, so wait on the DB state instead.
        await expect.poll(
          async () => (await db.query(`SELECT status,review_status FROM risk_cases WHERE id=$1`, [caseId])).rows[0],
          { timeout: 15_000 },
        ).toMatchObject({ status: 'in_progress', review_status: 'rework' })

        await page.reload()
        const returned = page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
        await expect(returned.getByText('ส่งกลับแก้ไข', { exact: true })).toBeVisible()
        await returned.locator('#risk-resolution-camera').setInputFiles({ name: 'evidence-new.png', mimeType: 'image/png', buffer: png })
        await returned.locator('#risk-resolution-note').fill('ถ่ายภาพหลักฐานใหม่แล้ว')
        await returned.getByRole('button', { name: 'ส่งตรวจรับงาน' }).click()
        await expect(returned.getByText('รอตรวจรับงาน')).toBeVisible()
        const resubmitted = (await db.query(`SELECT review_status,resolution_image_key FROM risk_cases WHERE id=$1`, [caseId])).rows[0]
        expect(resubmitted.review_status).toBe('pending')
        expect(resubmitted.resolution_image_key).not.toBe(photoKey)
        photoKey = resubmitted.resolution_image_key
        await adminPage.reload()
        await expect(adminPage.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })).toBeVisible()
      }
      await review.getByRole('button', { name: 'ตรวจรับงาน' }).click()
      await expect(review.getByText('เสร็จสิ้น (ตรวจรับแล้ว)')).toBeVisible()
    } finally {
      await adminPage.close()
    }
    expect((await db.query(`SELECT review_status FROM risk_cases WHERE id=$1`, [caseId])).rows[0].review_status).toBe('approved')
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' }).getByText('เสร็จสิ้น (ตรวจรับแล้ว)')).toBeVisible()
  } finally {
    if (caseId && !photoKey) {
      const saved = await db.query(`SELECT resolution_image_key FROM risk_cases WHERE id=$1`, [caseId])
      photoKey = saved.rows[0]?.resolution_image_key
    }
    if (detectionId) await db.query(`DELETE FROM detection_reviews WHERE detection_id=$1`, [detectionId])
    if (detectionId) await db.query(`DELETE FROM detections WHERE id=$1`, [detectionId])
    if (caseId) await db.query(`DELETE FROM risk_cases WHERE id=$1`, [caseId])
    if (videoId) await db.query(`DELETE FROM video_uploads WHERE id=$1`, [videoId])
    await db.end()
    if (photoKey) {
      expect(path.basename(photoKey)).toBe(photoKey)
      await unlink(path.join(process.env.E2E_VIDEO_UPLOAD_DIR || defaultUploadDir, 'risk-case-photos', photoKey))
    }
  }
})
}
