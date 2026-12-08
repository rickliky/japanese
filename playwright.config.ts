import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/portal.spec.ts',
  use: { baseURL: 'http://127.0.0.1:4173/japanese/' },
  webServer: {
    command: 'npm run preview -- --base=/japanese/ --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173/japanese/',
  },
  projects: [
    { name: 'Desktop Chromium', use: devices['Desktop Chrome'] },
    { name: 'Mobile WebKit', use: devices['iPhone SE'] },
  ],
})
