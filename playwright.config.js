import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Usa el Chromium ya cacheado en ~/.cache/ms-playwright sin descargar otro navegador
function encontrarChromium() {
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(base)) return undefined;
  const entradas = fs
    .readdirSync(base)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort()
    .reverse();
  for (const dir of entradas) {
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const candidato = path.join(base, dir, sub);
      if (fs.existsSync(candidato)) return candidato;
    }
  }
  return undefined;
}

const executablePath = encontrarChromium();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 35_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.mjs',
  globalTeardown: './e2e/global-teardown.mjs',
  use: {
    baseURL: 'http://127.0.0.1:3179',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: 'celular',
      use: {
        viewport: { width: 360, height: 780 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'tablet',
      use: {
        viewport: { width: 800, height: 1280 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'pc',
      use: {
        viewport: { width: 1920, height: 1080 },
        hasTouch: false,
        isMobile: false,
      },
    },
  ],
});
