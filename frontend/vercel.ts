import type { VercelConfig } from "@vercel/config/v1";
const origin = new URL(process.env.BACKEND_ORIGIN || "");
if (
  origin.protocol !== "https:" ||
  origin.pathname !== "/" ||
  origin.username ||
  origin.password ||
  origin.search ||
  origin.hash
)
  throw Error("BACKEND_ORIGIN must be an HTTPS origin");
export const config: VercelConfig = {
  framework: "vite",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  rewrites: [
    { source: "/api/:path*", destination: origin.origin + "/api/:path*" },
    {
      source: "/((?!api/|assets/|institutions/|projects/|projects/).*)",
      destination: "/index.html",
    },
  ],
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' https://api.github.com; frame-src https://www.youtube.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
        },
      ],
    },
  ],
};
