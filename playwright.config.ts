import { defineConfig, devices } from '@playwright/test'

const live = process.env.DICONSILE_URL
const baseURL = live || 'http://127.0.0.1:4173/Diconsile/'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  reporter: 'list',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: live
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --strictPort',
        url: baseURL,
      },
})
