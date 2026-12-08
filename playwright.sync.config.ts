import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/sync.spec.ts',
  use: { baseURL: 'http://127.0.0.1:4175/' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4175 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4175/',
    env: {
      NIHONGO_PUBLIC_SUPABASE_URL: 'https://nihongo-auth.test',
      NIHONGO_PUBLIC_SUPABASE_KEY: 'sb_publishable_mock_test_key',
      NIHONGO_PUBLIC_EMAIL_CODE_ENABLED: 'true',
    },
  },
  projects: [
    { name: 'Desktop Chromium', use: devices['Desktop Chrome'] },
    { name: 'Mobile WebKit', use: devices['iPhone SE'] },
  ],
})
