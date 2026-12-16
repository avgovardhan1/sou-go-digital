# SouGo Connect
Reusable multi-tenant SaaS foundation for CRM, WhatsApp, automation, team, analytics, billing and integrations.

## Deployment layout
This starter lives in the `sougo-connect/` folder on branch `sougo-connect-foundation` so the existing production `main` branch and SouGo Digital website remain untouched.

- `index.html`: responsive Super Admin dashboard
- `worker.js`: Cloudflare Worker API
- `schema.sql`: D1 schema reference (the live D1 database has been initialized separately)

## Cloudflare resources
- D1: `sougo-connect-db`
- Worker: `sougo-connect-api` (deployment to follow)
- Git branch: `sougo-connect-foundation`

Set Worker secrets before enabling authentication:
- `SESSION_SECRET`: long random secret
- `BOOTSTRAP_SECRET`: different long random one-time setup secret
- `APP_ORIGIN`: exact dashboard origin

Do not commit secrets. Bootstrap the first super-admin once with POST /api/auth/bootstrap. Never use default credentials.

This is an initial foundation, not production-ready until rate limiting, MFA, password recovery, audit review, webhook signature verification, tenant-isolation tests, backups and security review are completed.
