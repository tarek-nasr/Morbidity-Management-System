import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite/plugin"
import fs from "node:fs";

// Version shown at the bottom of the sidebar. Read only: the web resource build
// (Webresource/kit/vite.webresource.config.ts) is what bumps it.
function appVersion(): string {
  try {
    return JSON.parse(fs.readFileSync(new URL("./Webresource/version.json", import.meta.url), "utf8")).version ?? "";
  } catch {
    return "";
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), powerApps()],
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
});
