import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { test, expect } from '@playwright/test'

const superadmin = {
  username: process.env.E2E_SUPERADMIN_USERNAME,
  password: process.env.E2E_SUPERADMIN_PASSWORD,
}

async function login(page, account) {
  await page.goto('/login')
  await page.locator('#username').fill(account.username)
  await page.locator('#password').fill(account.password)
  const loginResp = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  expect((await loginResp).status()).toBe(200)
}

test('superadmin creates, edits, assigns a user to, and deletes a department', async ({ page }) => {
  const dsn = process.env.E2E_DATABASE_DSN
  test.skip(!dsn || !superadmin.username || !superadmin.password, 'Set E2E_DATABASE_DSN and E2E_SUPERADMIN_*')
  test.skip(process.env.E2E_ALLOW_MUTATION !== '1', 'Set E2E_ALLOW_MUTATION=1 (test database only)')
  expect(new URL(dsn).pathname).toBe('/dashcam_patrol_test')
  await page.setViewportSize({ width: 1440, height: 900 })

  const db = new pg.Client({ connectionString: dsn })
  await db.connect()

  const suffix = randomUUID().slice(0, 8)
  const initialName = `แผนกทดสอบ-${suffix}`
  const editedName = `แผนกปรับปรุง-${suffix}`
  let memberUserId

  try {
    memberUserId = (
      await db.query(
        `INSERT INTO users(username, email, password_hash, role_id, is_active)
         VALUES($1, $2, 'unused', (SELECT id FROM roles WHERE name='user'), true)
         RETURNING id`,
        [`e2e_dept_member_${suffix}`, `e2e_dept_member_${suffix}@example.test`],
      )
    ).rows[0].id

    await login(page, superadmin)
    await page.goto('/superadmin/departments')
    await expect(page.getByRole('button', { name: 'เพิ่มแผนกใหม่' })).toBeVisible()

    // Create department
    await page.getByRole('button', { name: 'เพิ่มแผนกใหม่' }).click()
    await page.locator('#dept-name-input').fill(initialName)
    await page.locator('#dept-desc-input').fill('รายละเอียดเริ่มต้นสำหรับ E2E')
    const createResp = page.waitForResponse(
      (r) => r.url().endsWith('/api/departments') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'บันทึกแผนก' }).click()
    expect((await createResp).status()).toBe(201)

    const initialRow = page.getByRole('row').filter({ hasText: initialName })
    await expect(initialRow).toBeVisible()

    // Assign seeded member to this department and verify member count + ON DELETE SET NULL later
    const deptRow = await db.query(`SELECT id FROM departments WHERE name = $1`, [initialName])
    expect(deptRow.rowCount).toBe(1)
    const deptId = deptRow.rows[0].id
    await db.query(`UPDATE users SET department_id = $1 WHERE id = $2`, [deptId, memberUserId])

    // Edit department name
    await initialRow.getByRole('button', { name: /แก้ไข/ }).click()
    await page.locator('#dept-name-input').fill(editedName)
    const editResp = page.waitForResponse(
      (r) => r.url().includes(`/api/departments/${deptId}`) && r.request().method() === 'PUT',
    )
    await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
    expect((await editResp).status()).toBe(200)

    const editedRow = page.getByRole('row').filter({ hasText: editedName })
    await expect(editedRow).toBeVisible()
    await expect(editedRow).toContainText('1 คน')

    // Delete department via ConfirmDialog
    await editedRow.getByRole('button', { name: /ลบ/ }).click()
    const deleteResp = page.waitForResponse(
      (r) => r.url().includes(`/api/departments/${deptId}`) && r.request().method() === 'DELETE',
    )
    await page.getByRole('button', { name: 'ยืนยันลบแผนก' }).click()
    expect((await deleteResp).status()).toBe(200)
    await expect(page.getByRole('row').filter({ hasText: editedName })).toHaveCount(0)

    // Assigned user must remain active with department_id automatically cleared to NULL
    const memberCheck = await db.query(`SELECT is_active, department_id FROM users WHERE id = $1`, [memberUserId])
    expect(memberCheck.rows[0]).toEqual({ is_active: true, department_id: null })
  } finally {
    if (memberUserId) {
      await db.query(`DELETE FROM users WHERE id = $1`, [memberUserId])
    }
    await db.query(`DELETE FROM departments WHERE name = ANY($1)`, [[initialName, editedName]])
    await db.end()
  }
})
