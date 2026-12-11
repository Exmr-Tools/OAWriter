import { defineConfig, devices } from '@playwright/test'

// Runs against the production build (with its Content-Security-Policy) under the Pages base path.
const PORT = 4173

export default defineConfig({
  testDir: 'e2e',
  // CI runners have no GPU: WordCraft draws through software rendering, about 3x slower in Chromium.
  // Waits are scaled the same way (ci() in e2e/helpers.ts); a test may retry once there.
  timeout: process.env.CI ? 180_000 : 60_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  fullyParallel: true,
  // On CI each machine runs a slice of the tests (--shard) and also writes its results to blob-report/,
  // merged into one report afterwards (.github/workflows/deploy.yml).
  reporter: process.env.CI ? [['list'], ['blob']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/OAWriter/`,
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  // Chromium covers Edge and Chrome; WebKit covers Safari, which has its own caret and layout quirks.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 1000 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1400, height: 1000 } } },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/OAWriter/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
