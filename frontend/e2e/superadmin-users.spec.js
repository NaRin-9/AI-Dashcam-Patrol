import { test, expect } from '@playwright/test'
import pg from 'pg'

const superadmin = {
  username: process.env.E2E_SUPERADMIN_USERNAME,
  password: process.env.E2E_SUPERADMIN_PASSWORD,
}

async function login(page, account) {
  await page.goto('/login')
  await page.locator('#username').fill(account.username)
  await page.locator('#password').fill(account.password)
  const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  return loginResponse
}

async function openActions(page, username, item) {
  const row = page.getByRole('row').filter({ hasText: username })
  await row.getByRole('button', { name: `จัดการผู้ใช้ ${username}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test('superadmin creates, edits and suspends a user account', async ({ page, browser }) => {
  test.skip(!superadmin.username || !superadmin.password, 'Set E2E_SUPERADMIN_USERNAME and E2E_SUPERADMIN_PASSWORD')
  test.skip(process.env.E2E_ALLOW_MUTATION !== '1', 'Set E2E_ALLOW_MUTATION=1 (test database only): this spec creates and deletes users')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1440, height: 900 })

  const suffix = Date.now()
  const username = `e2e_new_${suffix}`
  const email = `${username}@example.test`
  const password = 'E2e-Pass-12345'
  const account = { username, password }
  let created = false

  async function expectLoginAllowed() {
    const context = await browser.newContext()
    const userPage = await context.newPage()
    const response = await login(userPage, account)
    expect((await response.json().catch(() => ({}))).user?.username ?? null).toBe(username)
    expect(response.status()).toBe(200)
    await expect(userPage).toHaveURL(/\/dashboard$/)
    await context.close()
  }

  async function expectLoginBlocked() {
    const context = await browser.newContext()
    const userPage = await context.newPage()
    const response = await login(userPage, account)
    expect(response.status()).not.toBe(200)
    await expect(userPage).toHaveURL(/\/login$/)
    await context.close()
  }

  try {
    const superLogin = await login(page, superadmin)
    expect(superLogin.status()).toBe(200)
    await page.goto('/superadmin/users')
    await expect(page.getByRole('button', { name: 'เพิ่มผู้ใช้งานใหม่' })).toBeVisible()

    // Create
    await page.getByRole('button', { name: 'เพิ่มผู้ใช้งานใหม่' }).click()
    await page.locator('#user-first-name').fill('E2E')
    await page.locator('#user-last-name').fill('Tester')
    await page.locator('#user-username').fill(username)
    await page.locator('#user-email').fill(email)
    await page.locator('#user-password').fill(password)
    await page.locator('#user-role').selectOption('1')
    const createResponse = page.waitForResponse(r => r.url().endsWith('/api/admin/users') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'บันทึกผู้ใช้' }).click()
    const createResult = await createResponse
    expect(createResult.status(), await createResult.text()).toBeLessThan(300)
    created = true

    const row = page.getByRole('row').filter({ hasText: username })
    await expect(row).toBeVisible()
    await expect(row).toContainText('ใช้งานอยู่')
    await expectLoginAllowed()

    // Edit
    await openActions(page, username, 'แก้ไข')
    await page.locator('#user-first-name').fill('Edited')
    await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
    await expect(page.getByRole('row').filter({ hasText: username })).toContainText('Edited')

    // Suspension keeps the user visible in the table as Inactive and blocks login.
    await openActions(page, username, 'แก้ไข')
    await page.locator('#user-is-active').uncheck()
    await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
    const suspendedRow = page.getByRole('row').filter({ hasText: username })
    await expect(suspendedRow).toBeVisible()
    await expect(suspendedRow).toContainText('ปิดใช้งาน')
    await expectLoginBlocked()

    // Reactivate: superadmin can re-enable the suspended account and login works again.
    await openActions(page, username, 'แก้ไข')
    await page.locator('#user-is-active').check()
    await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
    await expect(page.getByRole('row').filter({ hasText: username })).toContainText('ใช้งานอยู่')
    await expectLoginAllowed()
  } finally {
    // The app only soft-deletes users, so remove the test account from the
    // (isolated) test database. Never hides the real failure above.
    const dsn = process.env.E2E_DATABASE_DSN
    if (created && dsn) {
      const db = new pg.Client({ connectionString: dsn })
      try {
        await db.connect()
        await db.query(`DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE username=$1)`, [username])
        await db.query(`DELETE FROM users WHERE username=$1`, [username])
      } catch (error) {
        console.warn(`Cleanup of ${username} failed; delete it manually.`, error.message)
      } finally {
        await db.end().catch(() => {})
      }
    } else if (created) {
      console.warn(`E2E_DATABASE_DSN not set; user ${username} remains (inactive) in the database.`)
    }
  }
})
