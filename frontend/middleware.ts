import { rewrite } from "@vercel/functions";

export const config = { matcher: ["/api", "/api/:path*"] };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  const raw = process.env.BACKEND_ORIGIN?.trim();
  const backend = raw && URL.canParse(raw) ? new URL(raw) : null;
  if (
    !backend ||
    backend.protocol !== "https:" ||
    backend.pathname !== "/" ||
    backend.username ||
    backend.password ||
    backend.search ||
    backend.hash ||
    backend.origin === url.origin
  ) {
    return Response.json({ detail: "API origin unavailable" }, { status: 503 });
  }

  backend.pathname = url.pathname;
  backend.search = url.search;
  return rewrite(backend);
}
