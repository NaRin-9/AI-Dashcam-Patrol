import { test, expect } from '@playwright/test'

// These tests use the real backend. Start it with an isolated test database and
// provide dedicated accounts through environment variables.
const accounts = {
  user: { username: process.env.E2E_USER_USERNAME, password: process.env.E2E_USER_PASSWORD },
  admin: { username: process.env.E2E_ADMIN_USERNAME, password: process.env.E2E_ADMIN_PASSWORD },
  superadmin: { username: process.env.E2E_SUPERADMIN_USERNAME, password: process.env.E2E_SUPERADMIN_PASSWORD },
}

async function login(page, account) {
  await page.goto('/login')
  await page.locator('#username').fill(account.username)
  await page.locator('#password').fill(account.password)
  const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const response = await loginResponse
  expect(response.status()).toBe(200)
  return (await response.json()).user
}

test('invalid credentials show an error and stay on login', async ({ page }) => {
  test.skip(!accounts.user.username, 'Set E2E_USER_USERNAME to run against the backend')
  await page.goto('/login')
  await page.locator('#username').fill(accounts.user.username)
  await page.locator('#password').fill(`invalid-${Date.now()}`)
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page.getByRole('alert')).toContainText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
  await expect(page).toHaveURL(/\/login$/)
})

for (const [role, home] of [['user', '/dashboard'], ['admin', '/dashboard'], ['superadmin', '/superadmin']]) {
  test(`${role} signs in and reaches the correct home`, async ({ page }) => {
    const account = accounts[role]
    test.skip(!account.username || !account.password, `Set E2E_${role.toUpperCase()}_USERNAME and PASSWORD`)
    const user = await login(page, account)
    expect(user.role, `E2E_${role.toUpperCase()}_* must belong to a ${role} account`).toBe(role)
    await expect(page).toHaveURL(new RegExp(`${home}$`))
  })
}

test('user cannot open admin review page', async ({ page }) => {
  test.skip(!accounts.user.username || !accounts.user.password, 'Set E2E_USER_USERNAME and E2E_USER_PASSWORD')
  const user = await login(page, accounts.user)
  expect(user.role, 'E2E_USER_* must belong to a user account').toBe('user')
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/reviews')
  await expect(page.getByRole('heading', { name: /ไม่มีสิทธิ์เข้าถึงหน้านี้/ })).toBeVisible()
})

test('admin can open review queue but cannot open superadmin users', async ({ page }) => {
  test.skip(!accounts.admin.username || !accounts.admin.password, 'Set E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD')
  const user = await login(page, accounts.admin)
  expect(user.role, 'E2E_ADMIN_* must belong to an admin account').toBe('admin')
  await page.goto('/reviews')
  await expect(page.getByRole('heading', { name: 'เฟรมที่รอตรวจสอบ' })).toBeVisible()
  await expect(page.getByText('โหลดรายการรอตรวจไม่สำเร็จ')).toHaveCount(0)
  await page.goto('/superadmin/users')
  await expect(page.getByRole('heading', { name: /ไม่มีสิทธิ์เข้าถึงหน้านี้/ })).toBeVisible()
})

test('superadmin can open user management but cannot review frames', async ({ page }) => {
  test.skip(!accounts.superadmin.username || !accounts.superadmin.password, 'Set E2E_SUPERADMIN_USERNAME and E2E_SUPERADMIN_PASSWORD')
  const user = await login(page, accounts.superadmin)
  expect(user.role, 'E2E_SUPERADMIN_* must belong to a superadmin account').toBe('superadmin')
  await page.goto('/superadmin/users')
  await expect(page.getByRole('heading', { name: 'จัดการผู้ใช้งานในระบบ' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /ไม่มีสิทธิ์เข้าถึงหน้านี้/ })).toHaveCount(0)
  await page.goto('/reviews')
  await expect(page.getByRole('heading', { name: /ไม่มีสิทธิ์เข้าถึงหน้านี้/ })).toBeVisible()
})
