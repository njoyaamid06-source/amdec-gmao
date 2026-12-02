/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone", // build de production autonome (image Docker légère)
  // adresses autorisées à ouvrir le serveur de développement (tunnels HTTPS de test)
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok-free.dev", "*.loca.lt"],
  // Un seul point d'entrée : le navigateur n'appelle que cette adresse ; /api/... est transmis au backend.
  // (Un tunnel HTTPS n'expose qu'un port, et il n'y a plus de problème de CORS.)
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.BACKEND_URL ?? "http://localhost:8000"}/:path*` }];
  },
  async headers() {
    // le service worker ne doit jamais être gardé en cache par le navigateur, sinon les mises à jour n'arrivent pas
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
};
export default nextConfig;
