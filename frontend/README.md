# ksf.dev

Use Node 22.17+, npm ci and npm run dev. Run FastAPI as described in ../backend/README.md. Vite forwards /api to the local server. The public page can render bundled starter content before the first site save. Resume downloads and all admin operations require the API.

Run npm run build for production. Configure SPA fallback to index.html, and proxy /api to FastAPI on the same origin. Set VITE_API_BASE_URL only if changing the API prefix. Keep all service credentials in the backend.

With the local Vite server running, npm test and node tests/media.mjs check the UI in Edge using isolated test responses. The backend test suite also exercises the resume workflow in Edge.
