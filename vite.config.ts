import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // e0/ is the frozen experiment with its own node_modules: never scan, watch or resolve from it.
  optimizeDeps: { entries: ["index.html", "harness.html"] },
  resolve: { dedupe: ["react", "react-dom"] },
  server: { host: "127.0.0.1", port: 5330, strictPort: true, watch: { ignored: ["**/e0/**", "**/eval/runs/**", "**/presets/**"] } },
  preview: { host: "127.0.0.1", port: 5331, strictPort: true },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "netlify/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
