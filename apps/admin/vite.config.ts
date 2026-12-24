import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const target = process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8080";

export default defineConfig({
  plugins: [tailwindcss(), react()],
  server: { port: 5174, proxy: { "/api": { target, changeOrigin: true } } },
});
