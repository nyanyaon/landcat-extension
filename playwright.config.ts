import {defineConfig} from '@playwright/test'

// E2E tests load the production build from dist/chrome (run `pnpm build:chrome` first).
// Firefox: Playwright cannot load WebExtensions into Firefox, so Firefox is
// covered by the build + `web-ext lint` in CI only (see README "Testing").
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', {open: 'never'}]] : 'list'
})
