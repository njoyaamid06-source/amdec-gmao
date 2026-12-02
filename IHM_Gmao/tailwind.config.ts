import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1B2630",      // texte
        sub: "#4B5963",      // texte secondaire
        line: "#DDE1DA",     // filets
        paper: "#F3F4F1",    // fond
        nav: "#1E2A32",      // barre latérale
        navhi: "#33454F",    // élément actif de la barre
        accent: "#C2410C",   // actions principales
        accentdark: "#9A3412",
        ok: "#0F766E",
        danger: "#B91C1C",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
