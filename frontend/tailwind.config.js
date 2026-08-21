/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: "#0a0a0f",
        surface: "#12121a",
        surface2: "#1a1a24",
        neon: {
          DEFAULT: "#00f5d4",
          pink: "#ff2e9a",
          purple: "#8b5cf6",
        },
      },
      boxShadow: {
        neon: "0 0 20px rgba(0,245,212,0.35), 0 0 60px rgba(0,245,212,0.15)",
        "neon-pink": "0 0 20px rgba(255,46,154,0.35)",
      },
      animation: {
        "radar-ping": "radar-ping 2.5s cubic-bezier(0,0,0.2,1) infinite",
        "pulse-slow": "pulse 3s cubic-bezier(0.4,0,0.6,1) infinite",
      },
      keyframes: {
        "radar-ping": {
          "0%": { transform: "scale(0.2)", opacity: "0.8" },
          "100%": { transform: "scale(2)", opacity: "0" },
        },
      },
    },
  },
  plugins: [],
};
