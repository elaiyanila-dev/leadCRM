import fs from 'node:fs'
import process from 'node:process'
import { defineConfig } from '@playwright/test'

const port = Number(process.env.PLAYWRIGHT_APP_PORT || 4173)
const apiOrigin = process.env.PLAYWRIGHT_API_URL || 'https://api.example.test'
const browserCandidates = [
  process.env.PLAYWRIGHT_CHROMIUM_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium'
].filter(Boolean)

const executablePath = browserCandidates.find((candidate) => fs.existsSync(candidate))

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  expect: {
    timeout: 5_000
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    headless: true,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox']
    }
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port}`,
    port,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      VITE_API_URL: apiOrigin
    }
  }
})
