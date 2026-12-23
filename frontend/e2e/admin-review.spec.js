import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import pg from 'pg'
import { test, expect } from '@playwright/test'

for (const decision of ['confirmed', 'rejected']) {
test(`admin ${decision === 'confirmed' ? 'confirms' : 'rejects'} a seeded frame`, async ({ page }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  const adminPassword = process.env.E2E_ADMIN_PASSWORD
  test.skip(!adminPassword, 'Set E2E_ADMIN_PASSWORD for the temporary admin account')
  expect(dsn, 'Set E2E_DATABASE_DSN in the frontend PowerShell before running this test').toBeTruthy()
  expect(new URL(dsn).pathname, 'E2E_DATABASE_DSN must point to dashcam_patrol_test').toBe('/dashcam_patrol_test')

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()
  let videoId
  let detectionId
  let uploaderId
  let temporaryAdminId
  try {
    const adminName = `e2e_admin_${randomUUID()}`
    const passwordHash = await hash(adminPassword, 10)
    temporaryAdminId = (await db.query(`INSERT INTO users(username,email,password_hash,role_id) VALUES($1,$2,$3,(SELECT id FROM roles WHERE name='admin')) RETURNING id`, [adminName, `${adminName}@example.test`, passwordHash])).rows[0].id
    const uploaderName = `e2e_review_${randomUUID()}`
    uploaderId = (await db.query(`INSERT INTO users(username,email,password_hash,role_id) VALUES($1,$2,'unused',(SELECT id FROM roles WHERE name='user')) RETURNING id`, [uploaderName, `${uploaderName}@example.test`])).rows[0].id
    const key = `e2e-review-${randomUUID()}.mp4`
    videoId = (await db.query(`INSERT INTO video_uploads(uploaded_by,original_name,storage_key,size_bytes,status) VALUES($1,$2,$3,20,'processed') RETURNING id`, [uploaderId, key, key])).rows[0].id
    detectionId = (await db.query(`INSERT INTO detections(video_id,frame_offset_ms,risk_level,confidence,camera_latitude,camera_longitude) VALUES($1,1000,'near',0.9,13.75,100.5) RETURNING id`, [videoId])).rows[0].id

    await page.goto('/login')
    await page.locator('#username').fill(adminName)
    await page.locator('#password').fill(adminPassword)
    const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    const login = await loginResponse
    expect(login.status()).toBe(200)
    const session = await login.json()
    expect(session.user.role).toBe('admin')
    const queue = await page.request.get('/api/reviews', { headers: { Authorization: `Bearer ${session.accessToken}` } })
    expect(queue.status()).toBe(200)
    expect((await queue.json()).items.map(item => Number(item.id)), 'Backend must use the same dashcam_patrol_test database as E2E_DATABASE_DSN').toContain(detectionId)
    await page.goto('/reviews')
    const frame = page.getByRole('button', { name: new RegExp(`เฟรม #${detectionId}\\b`) })
    await expect(frame).toBeVisible()
    await frame.click()
    if (decision === 'confirmed') {
      await page.getByRole('button', { name: 'ยืนยันจุดเสี่ยง' }).click()
    } else {
      await page.getByRole('button', { name: 'ไม่ใช่จุดเสี่ยง' }).click()
      await page.getByRole('button', { name: 'ยืนยันว่าไม่ใช่จุดเสี่ยง' }).click()
    }
    await expect(frame).toHaveCount(0)
    const result = await db.query(`SELECT decision FROM detection_reviews WHERE detection_id=$1`, [detectionId])
    expect(result.rows.map(row => row.decision)).toContain(decision)
    if (decision === 'confirmed') {
      const riskCase = await db.query(`SELECT risk_level,status FROM risk_cases WHERE case_code=$1`, [`RISK-${detectionId}`])
      expect(riskCase.rows[0]).toMatchObject({ risk_level: 'near', status: 'open' })
    }
  } finally {
    if (detectionId) {
      await db.query(`DELETE FROM detection_reviews WHERE detection_id=$1`, [detectionId])
      await db.query(`DELETE FROM detections WHERE id=$1`, [detectionId])
      await db.query(`DELETE FROM risk_cases WHERE case_code=$1`, [`RISK-${detectionId}`])
    }
    if (videoId) await db.query(`DELETE FROM video_uploads WHERE id=$1`, [videoId])
    if (uploaderId) await db.query(`DELETE FROM users WHERE id=$1`, [uploaderId])
    if (temporaryAdminId) await db.query(`DELETE FROM refresh_tokens WHERE user_id=$1`, [temporaryAdminId])
    if (temporaryAdminId) await db.query(`DELETE FROM users WHERE id=$1`, [temporaryAdminId])
    await db.end()
  }
})
}
