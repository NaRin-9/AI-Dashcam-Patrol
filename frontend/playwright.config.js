import { defineConfig, devices } from '@playwright/test'

// Load E2E credentials from frontend/.env.e2e (git-ignored); real env vars win.
try { process.loadEnvFile('.env.e2e') } catch { /* file is optional */ }

// Safety: E2E always runs against an isolated stack, never the normal dev one.
//   backend  -> port 8001, database dashcam_patrol_test
//   frontend -> port 3100, proxying /api to the backend above
const TEST_DB = 'dashcam_patrol_test'
const BACKEND_PORT = 8001
const FRONTEND_PORT = 3100

const dsn = process.env.E2E_DATABASE_DSN
if (dsn && new URL(dsn).pathname !== `/${TEST_DB}`) {
  throw new Error(`E2E_DATABASE_DSN must point to ${TEST_DB}`)
}

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.js',
  // Specs share one database and some change shared accounts (password, users),
  // so they must not run in parallel across files.
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: `http://127.0.0.1:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      testIgnore: /mobile-smoke\.spec\.js/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      testMatch: /login\.spec\.js|mobile-smoke\.spec\.js/,
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: [
    {
      command: 'go run ./cmd/server',
      cwd: '../backend',
      env: { DB_NAME: TEST_DB, PORT: String(BACKEND_PORT), HOST: '127.0.0.1' },
      url: `http://127.0.0.1:${BACKEND_PORT}/api/health`,
      // Never attach to an already running server: it may use the real database.
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      env: { VITE_PROXY_TARGET: `http://127.0.0.1:${BACKEND_PORT}` },
      url: `http://127.0.0.1:${FRONTEND_PORT}/login`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
})
