import { test, expect } from '@playwright/test'

// Load E2E credentials from frontend/.env.e2e (git-ignored); real env vars win.
try { process.loadEnvFile('.env.e2e') } catch { /* file is optional */ }

const accounts = {
  user: {
    username: process.env.E2E_USER_USERNAME,
    password: process.env.E2E_USER_PASSWORD,
  },
  admin: {
    username: process.env.E2E_ADMIN_USERNAME,
    password: process.env.E2E_ADMIN_PASSWORD,
  },
  superadmin: {
    username: process.env.E2E_SUPERADMIN_USERNAME,
    password: process.env.E2E_SUPERADMIN_PASSWORD,
  },
}

async function login(page, account) {
  await page.goto('/login')
  await page.locator('#username').fill(account.username)
  await page.locator('#password').fill(account.password)

  const loginResponse = page.waitForResponse(
    response => response.url().endsWith('/api/auth/login')
  )

  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()

  const response = await loginResponse
  expect(response.status()).toBe(200)

  return (await response.json()).user
}

for (const [role, home] of [
  ['user', '/dashboard'],
  ['admin', '/dashboard'],
  ['superadmin', '/superadmin'],
]) {
  test(`${role} can log out from sidebar`, async ({ page }) => {
    const account = accounts[role]

    test.skip(!account.username || !account.password, `Set E2E_${role.toUpperCase()}_USERNAME and PASSWORD`)

    // กำหนดขนาดหน้าจอ Desktop
    await page.setViewportSize({ width: 1440, height: 900 })

    // Login
    const user = await login(page, account)

    expect(user.role).toBe(role)
    await expect(page).toHaveURL(new RegExp(`${home}$`))

    // เปิดเมนูโปรไฟล์ด้านซ้ายล่าง
    const profileButton = page.locator('.sidebar-user-trigger')

    await expect(profileButton).toBeVisible()
    await profileButton.click()

    // ตรวจสอบว่าเมนูถูกเปิด
    await expect(profileButton).toHaveAttribute('aria-expanded', 'true')

    // ค้นหาเมนูบัญชีผู้ใช้
    const accountMenu = page.getByRole('region', {
      name: 'ข้อมูลบัญชีผู้ใช้',
    })

    await expect(accountMenu).toBeVisible()

    // กดออกจากระบบ
    const logoutResponse = page.waitForResponse(
      response => response.url().endsWith('/api/auth/logout')
    )
    await accountMenu.getByRole('button', {
      name: 'ออกจากระบบ',
      exact: true,
    }).click()
    expect((await logoutResponse).status()).toBeLessThan(400)

    // ตรวจสอบว่ากลับมาหน้า Login
    await expect(page).toHaveURL(/\/login$/)

    // ทดลองกลับเข้าหน้าเดิม
    await page.goto(home)

    // ตรวจสอบว่าไม่สามารถเข้าถึงได้
    await expect(page).toHaveURL(/\/login$/)
  })
}