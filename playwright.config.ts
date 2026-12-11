import { defineConfig } from "@playwright/test";

// e2e runs against the production build served on 127.0.0.1:5331. NHTSA is always mocked in tests.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5331",
    viewport: { width: 390, height: 844 },
    launchOptions: { executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] },
  },
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://127.0.0.1:5331",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
