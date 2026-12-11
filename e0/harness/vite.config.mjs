import { defineConfig } from "vite";
export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  server: { host: "127.0.0.1", port: 5327, strictPort: true, fs: { allow: [new URL("..", import.meta.url).pathname] } },
  logLevel: "warn",
});
