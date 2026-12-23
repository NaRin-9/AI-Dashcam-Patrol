import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import pg from 'pg'

const dsn = process.env.E2E_DATABASE_DSN
test.skip(process.env.E2E_ALLOW_MUTATION !== '1' || !dsn, 'Requires write access to the isolated E2E database')

const user = { username: 'pw_' + randomUUID().slice(0, 16), password: 'Old-9a!' + randomUUID() }
const newPassword = 'New-9a!' + randomUUID()
let userId

async function withTestDB(run) {
  if (new URL(dsn).pathname !== '/dashcam_patrol_test') throw new Error('Expected isolated E2E database')
  const db = new pg.Client({ connectionString: dsn })
  await db.connect()
  try {
    await run(db)
  } finally {
    await db.end()
  }
}

test.beforeAll(async () => {
  await withTestDB(async db => {
    const result = await db.query(
      "INSERT INTO users(username,email,password_hash,role_id) VALUES($1,$2,$3,(SELECT id FROM roles WHERE name='user')) RETURNING id",
      [user.username, user.username + '@example.test', await hash(user.password, 10)]
    )
    userId = result.rows[0].id
  })
})

test.afterAll(async () => {
  if (!userId) return
  await withTestDB(async db => {
    await db.query('DELETE FROM refresh_tokens WHERE user_id=$1', [userId])
    await db.query('DELETE FROM users WHERE id=$1 AND username=$2', [userId, user.username])
  })
})

async function login(page, username, password) {
  await page.goto('/login')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  return loginResponse
}

async function changePassword(page, oldPassword, next, confirm = next) {
  await page.goto('/settings/security/password')
  await page.locator('input[name=oldPassword]').fill(oldPassword)
  await page.locator('input[name=newPassword]').fill(next)
  await page.locator('input[name=confirmPassword]').fill(confirm)
  await page.getByRole('button', { name: 'เปลี่ยนรหัสผ่าน', exact: true }).click()
}

test('user changes password and can only log in with the new one', async ({ page, browser }) => {
  test.setTimeout(90_000)

  expect((await login(page, user.username, user.password)).status()).toBe(200)

  // Validation: too short and mismatch are rejected without calling the API
  await changePassword(page, user.password, 'short')
  await expect(page.getByText('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร')).toBeVisible()
  await changePassword(page, user.password, newPassword, `${newPassword}x`)
  await expect(page.getByText('รหัสผ่านไม่ตรงกัน')).toBeVisible()

  // Wrong current password is rejected by the backend with a visible error message
  await changePassword(page, `${user.password}-wrong`, newPassword)
  await expect(page.getByRole('alert')).toContainText('รหัสผ่านปัจจุบันไม่ถูกต้อง')

  await changePassword(page, user.password, newPassword)
  await expect(page.getByRole('status')).toBeVisible()

  const fresh = await browser.newContext()
  try {
    const loginPage = await fresh.newPage()
    expect((await login(loginPage, user.username, user.password)).status()).toBe(401)
    expect((await login(loginPage, user.username, newPassword)).status()).toBe(200)
    await expect(loginPage).toHaveURL(/\/dashboard$/)
  } finally {
    await fresh.close()
  }
})
