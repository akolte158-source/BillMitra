import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiProxyTarget = env.API_PROXY_TARGET;

  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": "http://localhost:8787",
      },
    },
    preview: {
      allowedHosts: ["billmitra-lm54.onrender.com"],
      ...(mode === "production" && apiProxyTarget
        ? {
            proxy: {
              "/api": {
                target: apiProxyTarget,
                changeOrigin: true,
              },
            },
          }
        : {}),
    },
  };
});
