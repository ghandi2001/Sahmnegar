import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:18421",
    viewport: { width: 1366, height: 900 },
  },
  webServer: {
    command:
      "cd .. && .venv/bin/python -m uvicorn backend.app.main:app --port 18421",
    env: { SAHM_HOME: mkdtempSync(join(tmpdir(), "sahm-test-")) },
    url: "http://127.0.0.1:18421/api/state",
  },
});
