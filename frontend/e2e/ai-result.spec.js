import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { test, expect } from '@playwright/test'

test('E2E-09 shows completed video and AI detection waiting for admin review', async ({ browser }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  const userName = process.env.E2E_USER_USERNAME
  const userPassword = process.env.E2E_USER_PASSWORD
  const adminName = process.env.E2E_ADMIN_USERNAME
  const adminPassword = process.env.E2E_ADMIN_PASSWORD
  test.skip(!dsn || !userName || !userPassword || !adminName || !adminPassword, 'Set E2E_DATABASE_DSN and E2E_USER_*/E2E_ADMIN_*')
  expect(new URL(dsn).pathname).toBe('/dashcam_patrol_test')

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()
  let videoId, detectionId
  try {
    const owner = await db.query(`SELECT id FROM users WHERE username=$1`, [userName])
    expect(owner.rowCount).toBe(1)
    const name = `e2e-ai-${randomUUID()}.mp4`
    videoId = (await db.query(`INSERT INTO video_uploads(uploaded_by,original_name,storage_key,size_bytes,status,processing_started_at) VALUES($1,$2,$2,20,'processing',NOW()) RETURNING id`, [owner.rows[0].id, name])).rows[0].id

    const userPage = await browser.newPage()
    try {
      await userPage.goto('/login')
      await userPage.locator('#username').fill(userName)
      await userPage.locator('#password').fill(userPassword)
      await userPage.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
      await expect(userPage).toHaveURL(/\/dashboard$/)
      await userPage.goto('/my-videos')
      const row = userPage.locator('.my-videos-list li').filter({ hasText: name })
      await expect(row.getByText('กำลังประมวลผล')).toBeVisible()

      detectionId = (await db.query(`INSERT INTO detections(video_id,frame_offset_ms,risk_level,confidence,camera_latitude,camera_longitude) VALUES($1,1000,'near',0.9,13.75,100.5) RETURNING id`, [videoId])).rows[0].id
      await db.query(`UPDATE video_uploads SET status='processed',processed_at=NOW() WHERE id=$1`, [videoId])
      await userPage.reload()
      await expect(userPage.locator('.my-videos-list li').filter({ hasText: name }).getByText('ประมวลผลแล้ว')).toBeVisible()

      const adminPage = await browser.newPage()
      try {
        await adminPage.goto('/login')
        await adminPage.locator('#username').fill(adminName)
        await adminPage.locator('#password').fill(adminPassword)
        await adminPage.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
        await expect(adminPage).toHaveURL(/\/dashboard$/)
        await adminPage.goto('/reviews')
        await expect(adminPage.getByRole('button', { name: new RegExp(`เฟรม #${detectionId}\\b`) })).toBeVisible()
      } finally {
        await adminPage.close()
      }
    } finally {
      await userPage.close()
    }
  } finally {
    if (detectionId) await db.query(`DELETE FROM detection_reviews WHERE detection_id=$1`, [detectionId])
    if (detectionId) await db.query(`DELETE FROM detections WHERE id=$1`, [detectionId])
    if (videoId) await db.query(`DELETE FROM video_uploads WHERE id=$1`, [videoId])
    await db.end()
  }
})
