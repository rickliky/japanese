import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  publicDir: false,
  envDir: false,
  server: {
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem}', '**/.git/**',
        '**/private/**', '**/*handover.md', '**/nihongo-progress*.json', '**/progress.json', '**/current-state.json', '**/test-results/**',
      ],
    },
  },
})
