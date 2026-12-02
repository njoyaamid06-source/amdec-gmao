import type { MetadataRoute } from "next";

/** Rend l'application installable sur l'écran d'accueil du téléphone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AMDEC",
    short_name: "AMDEC",
    description: "AMDEC : gestion de maintenance assistée par ordinateur",
    id: "/",
    start_url: "/",
    scope: "/",
    orientation: "any",
    categories: ["business", "productivity"],
    display: "standalone",
    background_color: "#F3F4F1",
    theme_color: "#1E2A32",
    lang: "fr",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
