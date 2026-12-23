import { defineConfig } from '@playwright/test'

/**
 * Two projects:
 *  - studio: browser preview using the studio mock bridge (vite dev server)
 *  - electron: packaged Electron renderer built by electron-vite with FREEDIVE_E2E=1
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'pnpm dev:studio',
    url: 'http://127.0.0.1:4173/studio.html',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  },
  projects: [
    {
      name: 'studio',
      testMatch: /(?:studio|desktop-sizes)\.spec\.ts/,
      use: {
        baseURL: 'http://127.0.0.1:4173',
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        // Fresh storage per test: the onboarding wizard test clears
        // localStorage, which otherwise leaks into later tests.
        storageState: { cookies: [], origins: [] }
      }
    },
    {
      name: 'electron',
      testMatch: /electron\.spec\.ts/
    }
  ]
})
