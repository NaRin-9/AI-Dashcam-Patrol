import { test, expect } from '@playwright/test'

const user = { id: 'session-user', username: 'session-user', role: 'user' }

test('expired access token refreshes and retries the videos request', async ({ page }) => {
  let refreshes = 0
  let oldTokenRequests = 0
  let newTokenRequests = 0
  await page.route('**/api/auth/refresh', route => {
    refreshes += 1
    return route.fulfill({ json: { user, accessToken: refreshes === 1 ? 'old-token' : 'new-token' } })
  })
  await page.route('**/api/users/me', route => route.fulfill({ json: user }))
  await page.route('**/api/videos', route => {
    const authorization = route.request().headers().authorization
    if (authorization === 'Bearer old-token') {
      oldTokenRequests += 1
      return route.fulfill({ status: 401, json: { error: 'expired token' } })
    }
    if (authorization === 'Bearer new-token') {
      newTokenRequests += 1
      return route.fulfill({ json: { videos: [] } })
    }
    return route.fulfill({ status: 401, json: { error: 'missing token' } })
  })

  await page.goto('/my-videos')
  await expect(page.getByText('ยังไม่มีวิดีโอที่อัปโหลด')).toBeVisible()
  expect(oldTokenRequests).toBeGreaterThanOrEqual(1)
  expect(newTokenRequests).toBeGreaterThanOrEqual(1)
  expect(refreshes).toBeGreaterThanOrEqual(2)
})

test('missing refresh session redirects a protected page to login', async ({ page }) => {
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 401, json: { error: 'session expired' } }))
  await page.goto('/my-videos')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('button', { name: 'เข้าสู่ระบบ' })).toBeVisible()
})
