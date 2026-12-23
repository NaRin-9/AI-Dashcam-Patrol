import { test, expect } from '@playwright/test'

// Breakpoints follow Sidebar.jsx / App.jsx:
//   phone   <= 760px          bottom navigation + "เพิ่มเติม" drawer
//   tablet  761px - 1100px    side rail, collapsed by default
//   desktop > 1100px          side rail, expanded by default
const viewports = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 900, height: 1180 },
  { name: 'desktop', width: 1280, height: 800 },
]

const roles = {
  user: { home: '/dashboard', pages: ['/dashboard', '/risk-cases', '/my-videos', '/notifications'] },
  admin: { home: '/dashboard', pages: ['/dashboard', '/reviews', '/case-reviews', '/notifications'] },
  superadmin: { home: '/superadmin', pages: ['/superadmin', '/superadmin/users', '/superadmin/departments'] },
}

function accountFor(role) {
  const key = role.toUpperCase()
  return { username: process.env[`E2E_${key}_USERNAME`], password: process.env[`E2E_${key}_PASSWORD`] }
}

async function login(page, account) {
  await page.goto('/login')
  await page.locator('#username').fill(account.username)
  await page.locator('#password').fill(account.password)
  const loginResponse = page.waitForResponse(response => response.url().endsWith('/api/auth/login'))
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  expect((await loginResponse).status()).toBe(200)
}

async function expectNavigationLayout(page, viewport) {
  const sidebar = page.locator('.app-sidebar')
  const moreTrigger = page.locator('.sidebar-more-trigger')
  const railToggle = page.locator('.sidebar-toggle')

  if (viewport.name === 'phone') {
    await expect(moreTrigger).toBeVisible()
    await expect(railToggle).toHaveCount(0)
    return
  }
  await expect(railToggle).toBeVisible()
  await expect(moreTrigger).toHaveCount(0)
  await expect(sidebar).toHaveAttribute('data-expanded', viewport.name === 'tablet' ? 'false' : 'true')
}

// Lists visible elements that stick out past the right edge of the viewport,
// ignoring content inside its own horizontal scroll/clip container (e.g. wide tables).
function findHorizontalOverflow() {
  const limit = document.documentElement.clientWidth + 1
  const clipsX = el => ['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(el).overflowX)
  const offenders = []
  for (const el of document.body.querySelectorAll('*')) {
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || rect.right <= limit) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') continue
    let clipped = false
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (clipsX(parent) && parent.getBoundingClientRect().right <= limit) { clipped = true; break }
    }
    if (clipped) continue
    const id = el.id ? `#${el.id}` : ''
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''
    offenders.push(`${el.tagName.toLowerCase()}${id}${cls} right=${Math.round(rect.right)}`)
    if (offenders.length >= 5) break
  }
  return {
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    offenders,
  }
}

for (const viewport of viewports) {
  for (const [role, { home, pages }] of Object.entries(roles)) {
    test(`responsive layout fits ${viewport.name} ${viewport.width}px (${role})`, async ({ page }) => {
      const account = accountFor(role)
      test.skip(!account.username || !account.password, `Set E2E_${role.toUpperCase()}_USERNAME and PASSWORD`)

      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await login(page, account)
      await expect(page).toHaveURL(new RegExp(`${home}$`))

      for (const path of pages) {
        await test.step(path, async () => {
          await page.goto(path)
          await expect(page).toHaveURL(new RegExp(`${path}$`))
          await expectNavigationLayout(page, viewport)
          // Wait for page data so the check runs against the real content, not a loading placeholder.
          await expect(page.getByText(/กำลังโหลด/)).toHaveCount(0)

          const overflow = await page.evaluate(findHorizontalOverflow)
          expect(overflow.offenders, `${path} overflows horizontally at ${viewport.width}px`).toEqual([])
          expect(overflow.scrollWidth, `${path} page scrolls horizontally at ${viewport.width}px`).toBeLessThanOrEqual(overflow.clientWidth + 1)
        })
      }
    })
  }
}
