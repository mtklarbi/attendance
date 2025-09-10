import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { execSync } from 'child_process';

export default defineConfig({
  timeout: 60_000,
  testDir: 'tests',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'python app.py',
      port: 5002,
      reuseExistingServer: true,
      cwd: path.join(__dirname, '..', 'api'),
      timeout: 60_000,
    },
    {
      command: 'npm run dev',
      port: 5173,
      reuseExistingServer: true,
      cwd: __dirname,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  globalSetup: path.join(__dirname, 'tests', 'global-setup.ts'),
});

