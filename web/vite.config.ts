import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type PluginOption } from "vite";

// Dev rejimida /api so'rovlari Django serveriga uzatiladi.
// Host sarlavhasi saqlanadi (changeOrigin: false), shuning uchun
// namuna.localhost:5173 -> Django'da "namuna" tashkiloti tanlanadi.
const API_TARGET = process.env.API_TARGET ?? "http://127.0.0.1:8000";

// Telefondan sinash: `npm run dev:phone` — HTTPS (kamera faqat HTTPS da ishlaydi) va
// <manzil>.<kompyuter IP>.nip.io manzillari. Sertifikat o'zi yasaladi, telefonda bir marta «Davom etish» bosiladi.
const PHONE = process.env.PHONE === "1";

export default defineConfig(async () => {
  const plugins: PluginOption[] = [react(), tailwindcss()];
  if (PHONE) plugins.push((await import("@vitejs/plugin-basic-ssl")).default());
  return {
    plugins,
    server: {
      port: 5173,
      host: true,
      allowedHosts: [".localhost", ".nip.io"],
      proxy: {
        "/api": { target: API_TARGET, changeOrigin: false },
      },
    },
  };
});
