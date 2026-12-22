# ksf.dev deployment audit

**NOT READY FOR DEPLOYMENT**

Local systems pass the main workflows. The live Cloudinary key cannot create assets. Production routing, SMTP egress, Atlas network rules and HTTPS cookies still require a hosted deployment check. No release was made. Only the subsequently requested Talk With Friend media change was applied to existing public content. All destructive tests used isolated data.

## Results

| Area | Evidence |
| --- | --- |
| Frontend | Production build, TypeScript, ESLint and Edge tests passed. Tested 320, 375, 768, 1024, 1101, 1280, 1440 and 1920 px. Checked portrait, logos, themes, navigation, mobile menu, command palette, deep links, 404, form feedback, animation rendering and browser errors. |
| Backend | 12 pytest checks passed including three browser workflows. Uvicorn startup and MongoDB-backed health returned 200. Private inbox returned 401 when unsigned. Ruff and Python package checks passed. |
| Admin | Tested sign-in/out, expiry, secure cookie flags, throttling, profile crop, all six editor categories, filtering published data, CRUD, visibility, ordering, media library, settings, analytics, blog, certificate preview, resume and inbox. A second tab reflected saved changes. Analytics currently reports resume downloads only. Library removal removes references only. |
| Video and links | Verified keyboard playback, mute, fullscreen, pause and source/demo button targets using fixtures. GitHub profile responded 200. LinkedIn returned 999 to automated requests and needs manual confirmation. Neither project has source/demo URLs configured. Sapnon ka Kona has no actual media. |
| Resume | Validated the active Atlas PDF as one page without changing public counts. Verified download bytes, previews without counting, activation, rollback, unpublish, deletion, state refresh and counters with isolated records. |
| Storage | Atlas ping and public data reads passed. Cloudinary ping succeeded but an image creation attempt returned NotAllowed. JPEG, PNG, WebM, MP4 and PDF validation passed locally. Storage round-trips in the test suite use test adapters. The live media upload path remains blocked. The current portrait uses a local frontend asset and the active resume uses MongoDB. |
| Mail | Gmail login over TLS 1.3 passed. The configured recipient confirmed the earlier notification in Inbox and correct Reply-To. An accepted record was found in Atlas. A local authenticated SMTP fixture verified failed authentication, temporary failure, retained messages, retry, headers, rate limits, spam controls and admin actions. No new external mail or actual reply was sent during the audit. SMTP acceptance alone does not prove arrival. |
| Security | Reviewed typed inputs, query construction, React escaping, Markdown rendering, origin checks and restricted file handling. No matches for the five configured backend secret values in scanned files or frontend output. No Git repository existed for a history scan. Final npm audit and pip-audit reported zero known advisories in scanned sets. This is not a penetration test. |
| Hosting | Validated Vercel route patterns, local API proxy and Linux wheel dependency resolution. Docker was unavailable here. Railway, Atlas firewall rules, Vercel proxy behavior and deployed HTTPS have not been exercised. |

Not every possible UI state, external embed, provider integration, physical device or browser was tested. Remaining release gates include the real deployment checks below. The Zod bundler messages about stripped optimization comments do not prevent a production build.

## Fixes

- Added health checks, production startup guards, login limits, request size and write-origin enforcement, pre-upload authorization, redacted API errors, structured content validation, safe links and revision checks for stale saves. Existing site documents start at revision zero.
- Added image and video decoding checks plus PDF validation. Only trusted admins should upload media. This is not malware scanning.
- Fixed asset exclusions, UTF-8 punctuation, direct section navigation, replacing a failed video, certificate PDF opening and API error handling. Approved styling was retained.
- Added production headers, SPA and API routing, non-root container, Railway configuration, test fixtures, linting and dependency pins. Replaced a flagged image library with existing media decoding functionality and pinned a fixed routing dependency.

## Deploy to staging first

1. Use a private Git repository. Inspect staged files. Include frontend/public, both lockfiles, the example environment files, Dockerfile and routing files. Exclude all real environment files, keys, generated screenshots, local databases and virtual environments. Do not publish the backend directory as static assets.
2. Use a staging Atlas database with a database-specific user. Confirm backups and restore procedures before production. Never reseed or drop the existing database. The API initializes indexes and default settings without resetting existing documents.
3. Create a Railway Pro or higher service with root directory /backend and config file /backend/railway.json. Select the supplied Dockerfile. Enable a static outbound IP, add that IP as a /32 in Atlas Network Access and restrict access to known addresses. Use one always-running replica initially for the mail worker. Generate the Railway HTTPS domain. The container runs uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log. Set health check /api/health.
4. Reserve a stable frontend domain. Set the following variables in Railway. Use separate credentials for staging and production.

| Backend variable | Value |
| --- | --- |
| ENVIRONMENT | production |
| APP_ORIGIN | Exact HTTPS frontend origin with no path |
| MONGODB_URI | Atlas SRV connection string |
| MONGODB_DATABASE | Exact database name |
| ADMIN_EMAIL | Admin login |
| ADMIN_PASSWORD_HASH | Literal Argon2 hash including dollar signs. Generate locally using backend/README.md |
| CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET | Matching Cloudinary product environment with create, authenticated PDF access and deletion permissions |
| GMAIL_USER, GMAIL_APP_PASSWORD | Gmail login and Google App Password |
| CONTACT_RECEIVER_EMAIL | Destination inbox |
| PORT | Injected by Railway |

5. Deploy FastAPI. Verify the health endpoint returns 200 and status ok. Monitor startup failures and 5xx responses. Restrict request sizes and throttle writes at the edge. Verify trusted proxy handling of client IPs for rate limits. Avoid trusting arbitrary forwarded headers.
6. Import the frontend folder into Vercel. Use Node 22.x at least 22.18, Vite, npm ci, npm run build, output dist. Set BACKEND_ORIGIN to the Railway HTTPS origin without /api. Set VITE_API_BASE_URL to /api. Only the frontend variables belong on Vercel. The vercel.ts configuration proxies /api on the same origin and routes SPA navigation to index.html. Do not enable wildcard CORS. Preview deployments need a matching dedicated API origin policy and staging database.
7. Open /, /admin, /blog/<published-id>, /api/health and an unknown route. Check that cookies, Origin, Content-Length, content types, byte ranges, clipboard controls, image and video delivery, CSP and private cache headers work through Vercel. Verify that the Secure, HttpOnly, SameSite=Strict session disappears after logout. Verify API failures return JSON and do not fall through to the SPA.
8. Correct the Cloudinary key. Run portrait, certificate, video and resume upload, replacement, preview, download and deletion on staging. Check realistic upload sizes through both providers. API limits are 100 MiB for general media and 10 MiB for PDF resumes. Hosting limits can be lower. Add real project destinations, verify GitHub and LinkedIn manually, and test Safari, Firefox and physical phones.
9. Send an authorized contact test from the hosted site. Verify Gmail TCP 587 with STARTTLS from Railway, saved inbox record, delivery, Reply-To and failure recovery. Review monitoring and rollback procedures. Promote only after all critical checks pass. Keep the previous build available and preserve the database on rollback.

## Repeat locally

Create backend/.venv using Python 3.12. Install requirements-test.txt and activate it. Install pip-audit separately. Use Edge and a disposable local MongoDB instance. Set TEST_MONGODB_URI only to this instance. Tests create and drop temporary databases.

- frontend directory — npm ci, npm run lint, npm run typecheck, npm run build, npm audit. Build before pytest because browser tests serve dist.
- backend directory — ruff check ., ruff format --check ., python -m pytest -q, pip-audit -r requirements.txt. Keep ports 5181 and 58008 through 58010 free.
- With Vite on 5173 and the API on 8000 run npm test, node tests/media.mjs and node tests/public.mjs in frontend. The last check requires the configured portrait and active resume. It uses port 5184.

[Railway SMTP](https://docs.railway.com/networking/outbound-networking) · [Static IPs](https://docs.railway.com/networking/static-outbound-ips) · [Health checks](https://docs.railway.com/deployments/healthchecks) · [Atlas Network Access](https://www.mongodb.com/docs/atlas/security/ip-access-list/) · [Vercel rewrites](https://vercel.com/docs/routing/rewrites) · [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-ts)

