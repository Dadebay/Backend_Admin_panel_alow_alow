import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const folder = process.env.SCHEDULED_LIVE_QA_DIR;
if (!folder) throw new Error("Run the isolated API test:integration command");
const port = Number(process.env.SCHEDULED_LIVE_BROWSER_PORT ?? "4187");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid isolated browser port");
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/browser",
  outputDir: resolve(folder,"browser-results"),
  workers: 1,
  use: { baseURL:origin,headless:true,trace:"retain-on-failure" },
  projects:[{name:"chromium-desktop",use:{browserName:"chromium",channel:"chrome",viewport:{width:1440,height:1000}}}],
  webServer:{command:`npm run preview -- --outDir "$SCHEDULED_QA_ADMIN_OUT_DIR" --host 127.0.0.1 --port ${port} --strictPort`,env:{SCHEDULED_QA_ADMIN_OUT_DIR:resolve(folder,"admin-build")},url:origin,reuseExistingServer:false,timeout:60000},
});
