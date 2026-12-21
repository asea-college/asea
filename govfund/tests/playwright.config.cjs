const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: __dirname,
  testMatch: "ui.spec.cjs",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:8765",
    headless: true,
    ...(process.platform === "win32" ? { channel: "chrome" } : {}),
  },
  webServer: {
    command: "python -m http.server 8765 --bind 127.0.0.1",
    cwd: require("path").resolve(__dirname, "../.."),
    url: "http://127.0.0.1:8765/govfund/",
    reuseExistingServer: false,
  },
});
