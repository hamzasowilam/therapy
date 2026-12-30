import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true }, // the API only accepts this address (CORE_CORS_ORIGINS)
  build: {
    target: "es2022",
    sourcemap: "hidden", // made, but not mentioned in the files. The Dockerfile keeps them off the server
    chunkSizeWarningLimit: 700, // livekit-client is ~600 KB and only loads in a session
    assetsInlineLimit: 0, // the security policy refuses fonts written into the stylesheet as data: addresses
  },
  test: { environment: "node", setupFiles: ["src/test-setup.ts"], include: ["src/**/*.test.ts"] },
});
