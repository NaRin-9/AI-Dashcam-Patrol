import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { test, expect } from '@playwright/test'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l90AAAAASUVORK5CYII=', 'base64')
const defaultUploadDir = fileURLToPath(new URL('../../backend/data/videos', import.meta.url))

async function login(page, username, password, expectedRole) {
  await page.goto('/login')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  const response = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const result = await response
  expect(result.status()).toBe(200)
  expect((await result.json()).user.role).toBe(expectedRole)
}

test('full closed-loop workflow: admin confirms AI detection -> user resolves with photo -> admin approves', async ({ browser }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  const userName = process.env.E2E_USER_USERNAME
  const userPassword = process.env.E2E_USER_PASSWORD
  const adminName = process.env.E2E_ADMIN_USERNAME
  const adminPassword = process.env.E2E_ADMIN_PASSWORD
  test.skip(!dsn || !userName || !userPassword || !adminName || !adminPassword, 'Set E2E_DATABASE_DSN and E2E_USER_*/E2E_ADMIN_*')
  expect(new URL(dsn).pathname).toBe('/dashcam_patrol_test')

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()

  let videoId
  let detectionId
  let caseCode
  let photoKey

  try {
    const ownerRes = await db.query(`SELECT id FROM users WHERE username = $1`, [userName])
    expect(ownerRes.rowCount).toBe(1)
    const ownerId = ownerRes.rows[0].id

    const storageKey = `e2e-closed-loop-${randomUUID()}.mp4`
    videoId = (
      await db.query(
        `INSERT INTO video_uploads(uploaded_by, original_name, storage_key, size_bytes, status)
         VALUES($1, $2, $3, 32, 'processed') RETURNING id`,
        [ownerId, storageKey, storageKey],
      )
    ).rows[0].id

    detectionId = (
      await db.query(
        `INSERT INTO detections(video_id, frame_offset_ms, risk_level, confidence, camera_latitude, camera_longitude)
         VALUES($1, 1500, 'touching', 0.94, 13.7563, 100.5018) RETURNING id`,
        [videoId],
      )
    ).rows[0].id
    caseCode = `RISK-${detectionId}`

    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const userContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const adminPage = await adminContext.newPage()
    const userPage = await userContext.newPage()

    try {
      // 1. Admin confirms the raw AI detection in /reviews -> generates RISK-<detectionId>
      await login(adminPage, adminName, adminPassword, 'admin')
      await adminPage.goto('/reviews')
      const frameBtn = adminPage.getByRole('button', { name: new RegExp(`เฟรม #${detectionId}\\b`) })
      await expect(frameBtn).toBeVisible()
      await frameBtn.click()
      await adminPage.getByRole('button', { name: 'ยืนยันจุดเสี่ยง' }).click()
      await expect(frameBtn).toHaveCount(0)

      // 2. Field user opens the newly created case in /risk-cases, starts work, and uploads resolution evidence
      await login(userPage, userName, userPassword, 'user')
      await userPage.goto(`/risk-cases?case=${caseCode}`)
      const userDialog = userPage.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
      await expect(userDialog).toBeVisible()
      await userDialog.getByRole('button', { name: 'เริ่มดำเนินการ' }).click()
      await expect(userDialog.getByText('กำลังดำเนินการ')).toBeVisible()

      await userDialog.locator('#risk-resolution-camera').setInputFiles({
        name: 'closed-loop.png',
        mimeType: 'image/png',
        buffer: png,
      })
      await userDialog.locator('#risk-resolution-note').fill('ตัดแต่งกิ่งไม้พ้นแนวสายไฟเรียบร้อย')
      await userDialog.getByRole('button', { name: 'ส่งตรวจรับงาน' }).click()
      await expect(userDialog.getByText('รอตรวจรับงาน')).toBeVisible()

      // 3. Admin verifies and approves the completed work in /case-reviews
      await adminPage.goto(`/case-reviews?case=${caseCode}`)
      const reviewDialog = adminPage.getByRole('dialog', { name: 'รายละเอียดจุดเสี่ยง' })
      await expect(reviewDialog).toBeVisible()
      await reviewDialog.getByRole('button', { name: 'ตรวจรับงาน' }).click()
      await expect(reviewDialog.getByText('เสร็จสิ้น (ตรวจรับแล้ว)')).toBeVisible()

      const finalRow = (
        await db.query(`SELECT status, review_status, resolution_image_key FROM risk_cases WHERE case_code = $1`, [caseCode])
      ).rows[0]
      expect(finalRow).toMatchObject({ status: 'resolved', review_status: 'approved' })
      photoKey = finalRow.resolution_image_key
    } finally {
      await adminContext.close()
      await userContext.close()
    }
  } finally {
    if (caseCode && !photoKey) {
      const saved = await db.query(`SELECT resolution_image_key FROM risk_cases WHERE case_code = $1`, [caseCode])
      photoKey = saved.rows[0]?.resolution_image_key
    }
    if (detectionId) {
      await db.query(`DELETE FROM detection_reviews WHERE detection_id = $1`, [detectionId])
      await db.query(`DELETE FROM detections WHERE id = $1`, [detectionId])
    }
    if (caseCode) {
      await db.query(`DELETE FROM risk_cases WHERE case_code = $1`, [caseCode])
    }
    if (videoId) {
      await db.query(`DELETE FROM video_uploads WHERE id = $1`, [videoId])
    }
    await db.end()
    if (photoKey && path.basename(photoKey) === photoKey) {
      await unlink(path.join(process.env.E2E_VIDEO_UPLOAD_DIR || defaultUploadDir, 'risk-case-photos', photoKey)).catch(() => {})
    }
  }
})
