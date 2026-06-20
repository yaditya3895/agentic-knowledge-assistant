import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: {
          DEFAULT: "#13151a",
          soft: "#2a2e38",
          muted: "#6b7280",
        },
        paper: {
          DEFAULT: "#f7f6f3",
          raised: "#ffffff",
          sunken: "#eeece6",
        },
        signal: {
          DEFAULT: "#3a5a40",
          soft: "#588157",
          faint: "#dce6dd",
        },
        flag: {
          DEFAULT: "#b5651d",
          faint: "#f4e3d3",
        },
      },
    },
  },
  plugins: [],
};

export default config;
