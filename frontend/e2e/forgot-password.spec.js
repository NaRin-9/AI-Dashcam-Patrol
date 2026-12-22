import { createHash, randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import pg from 'pg'
import { test, expect } from '@playwright/test'

function crackSixDigitOTP(otpHash) {
  for (let i = 0; i < 1_000_000; i++) {
    const code = String(i).padStart(6, '0')
    if (createHash('sha256').update(code).digest('hex') === otpHash) {
      return code
    }
  }
  throw new Error('Could not find matching 6-digit OTP for stored SHA-256 hash')
}

test('user resets forgotten password via 6-digit OTP and logs in with new credentials', async ({ page }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  test.skip(!dsn, 'Set E2E_DATABASE_DSN pointing to dashcam_patrol_test')
  expect(new URL(dsn).pathname).toBe('/dashcam_patrol_test')

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()

  const suffix = randomUUID().slice(0, 8)
  const username = `e2e_forgot_${suffix}`
  const email = `${username}@example.test`
  const oldPassword = 'OldResetPass-123!'
  const newPassword = 'NewResetPass-456!'
  let userId

  try {
    const passwordHash = await hash(oldPassword, 10)
    userId = (
      await db.query(
        `INSERT INTO users(username, email, password_hash, role_id, is_active)
         VALUES($1, $2, $3, (SELECT id FROM roles WHERE name='user'), true)
         RETURNING id`,
        [username, email, passwordHash],
      )
    ).rows[0].id

    await page.goto('/login')
    await page.getByRole('link', { name: /forgot password/i }).click()
    await expect(page).toHaveURL(/\/reset-password$/)

    // Step 1: Request OTP
    await page.locator('#email').fill(email)
    const forgotResp = page.waitForResponse(
      (r) => r.url().endsWith('/api/auth/forgot-password') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Send verification code' }).click()
    expect((await forgotResp).status()).toBe(200)

    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

    // Read the newly generated OTP SHA-256 hash from the isolated test DB and recover the 6-digit code
    const otpRow = await db.query(
      `SELECT otp_hash FROM password_reset_otps
       WHERE user_id = $1 AND used_at IS NULL AND verified_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId],
    )
    expect(otpRow.rowCount).toBe(1)
    const otpCode = crackSixDigitOTP(otpRow.rows[0].otp_hash)

    // Step 2: Enter 6-digit OTP
    for (let idx = 0; idx < 6; idx++) {
      await page.getByLabel(`Digit ${idx + 1}`).fill(otpCode[idx])
    }
    const verifyResp = page.waitForResponse(
      (r) => r.url().endsWith('/api/auth/verify-otp') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Verify code' }).click()
    expect((await verifyResp).status()).toBe(200)

    // Step 3: Set new password
    await expect(page.getByRole('heading', { name: 'Set new password' })).toBeVisible()
    await page.locator('#password').fill(newPassword)
    await page.locator('#confirm').fill(newPassword)

    const resetResp = page.waitForResponse(
      (r) => r.url().endsWith('/api/auth/reset-password') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Reset password' }).click()
    expect((await resetResp).status()).toBe(200)

    await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible()
    await page.getByRole('button', { name: 'Continue to sign in' }).click()
    await expect(page).toHaveURL(/\/login$/)

    // Old password must be rejected
    await page.locator('#username').fill(username)
    await page.locator('#password').fill(oldPassword)
    const oldLoginResp = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'))
    await page.getByRole('button', { name: 'Sign in' }).click()
    expect((await oldLoginResp).status()).toBe(401)

    // New password must log in cleanly
    await page.locator('#password').fill(newPassword)
    const newLoginResp = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'))
    await page.getByRole('button', { name: 'Sign in' }).click()
    expect((await newLoginResp).status()).toBe(200)
    await expect(page).toHaveURL(/\/dashboard$/)
  } finally {
    if (userId) {
      await db.query(`DELETE FROM password_reset_otps WHERE user_id = $1`, [userId])
      await db.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId])
      await db.query(`DELETE FROM users WHERE id = $1`, [userId])
    }
    await db.end()
  }
})
