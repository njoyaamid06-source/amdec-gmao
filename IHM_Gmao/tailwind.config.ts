import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0F172A",        // texte
        sub: "#5B6578",        // texte secondaire
        line: "#D3E1D6",       // filets
        paper: "#EAF3EC",      // fond de l'application (vert sauge)
        nav: "#0E1726",        // barre latérale
        navhi: "#1B2638",      // élément survolé de la barre
        accent: "#C2410C",     // actions principales (orange AMDEC)
        accentdark: "#9A3412",
        accentsoft: "#FFF1E8", // fond discret de l'accent
        mist: "#F1F7F3",       // survol et en-têtes de tableau (vert très pâle)
        forest: "#0B3B2E",     // titres (vert très foncé)
        leafsoft: "#D9EEE0",   // pastilles d'icônes vertes
        ok: "#0F766E",
        danger: "#B91C1C",
      },
      fontFamily: {
        sans: ['"Inter"', "system-ui", "sans-serif"],
      },
      borderRadius: {
        md: "0.625rem",
        lg: "0.75rem",
        xl: "1rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.05)",
        pop: "0 8px 24px rgba(15,23,42,0.10)",
      },
    },
  },
  plugins: [],
};
export default config;
