import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import basicSsl from "@vitejs/plugin-basic-ssl";

// HTTPS is required for WebRTC + File System Access API on any host
// other than "localhost". basicSsl gives you a self-signed cert so you
// can test from your phone over your LAN IP, e.g. https://192.168.1.5:5173
//
// The `/ws` proxy means the browser only ever talks to port 5173 (one
// cert to trust, one link to share). Vite forwards that connection to
// the signaling server on 8080 server-side, where `secure: false`
// skips cert verification on that internal hop — the backend's
// self-signed cert never has to be trusted by the browser at all.
export default defineConfig({
  plugins: [react(), basicSsl()],
  server: {
    host: true, // listen on 0.0.0.0 so phones on the same Wi-Fi can reach it
    https: true,
    port: 5173,
    proxy: {
      "/ws": {
        target: "wss://localhost:8080",
        ws: true,
        secure: false,
        changeOrigin: true,
      },
    },
  },
});
