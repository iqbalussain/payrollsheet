# Muse Payroll API — Deploy Checklist (prepare only, deploy needs Seyed approval)

Copied into project 2026-12-24: src/lib/muse-api/core.ts, db.server.ts;
src/routes/api/muse/$.ts; supabase/migrations/20261224_muse_api.sql;
docs/MUSE-API.md, docs/MUSE-CONNECTOR-DRAFT.md, .env.example (names only).

## 1. Build locally on MITCPC (Antigravity/terminal)
- npm run build   (TanStack Router plugin regenerates src/routeTree.gen.ts — new /api/muse/$ route appears; do not hand-edit routeTree.gen.ts)
- npm run lint
- npm test        (vitest run src/lib/__tests__)
Fix any type errors in muse-api files before deploy; send errors to Muse.

## 2. Supabase migration
- Apply supabase/migrations/20261224_muse_api.sql in Supabase SQL editor / supabase db push.
- Creates muse_api_audit + muse_api_idempotency, RLS on, no anon access.

## 3. Env vars in hosting (payroll.mitcoman.com) — names only, values via hosting secrets
- MUSE_API_KEY (generate 32+ random chars)
- GEMINI_API_KEY (Google AI Studio), GEMINI_MODEL=gemini-2.5-flash (optional)
- GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, GOOGLE_SHEET_ID
- Existing Supabase server vars already present — do not change.
Never paste secret values in chat. Same MUSE_API_KEY goes into Muse Secure Vault.

## 4. Google Sheets
- Create service account in Google Cloud, enable Sheets API, download JSON key.
- Share target Sheet with service-account email as Editor.
- Put email + private key + sheet ID in hosting secrets (step 3).

## 5. Deploy
- Hosting: vite.config uses @lovable.dev/vite-tanstack-config, nitro Cloudflare default target.
  Deploy via the existing payroll.mitcoman.com pipeline used for previous releases
  (confirm exact command/dashboard with Seyed — not found in package.json scripts).
- Smoke test: GET https://payroll.mitcoman.com/api/muse/health with X-Api-Key header.
- Then Muse creates custom connector (docs/MUSE-CONNECTOR-DRAFT.md) and Seyed enters MUSE_API_KEY via secure capture.
