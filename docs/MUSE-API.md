# Muse Payroll API — /api/muse/*
Auth: `X-Api-Key: <MUSE_API_KEY>` or `Authorization: Bearer <key>`. Rate limit 120/min/IP (MUSE_API_RATE_LIMIT).
Writes: JSON `confirm:true` + `Idempotency-Key` header (>=8 chars). Every call audited to `muse_api_audit`.

## Read
- GET health
- GET employees?q=&limit=25 — id,name,trade,status only
- GET payroll/summary?month=YYYY-MM&site=
- GET batches?month=&status=
- GET advances/outstanding?month=YYYY-MM&site=
- GET attendance/summary?month=YYYY-MM&site=

## Write
- POST advances {line_id,new_advance,confirm}
- POST payments/mark-paid {line_id,employee_id,amount,expected_paid,confirm} (uses app RPC adjust_approved_payroll_payments)
- POST batches/mark-paid {batch_id,confirm}
- PATCH employees/:id {name|trade|status|hourly_rate|default_food_deduction,confirm}

## Gemini (server-side GEMINI_API_KEY, aggregates only)
- POST ai/summarise {month,site?,confirm}
- POST ai/draft-message {topic,language?,confirm}

## Google Sheets (service account)
- POST sheets/export-summary {month,site?,spreadsheet_id?,range?,confirm}
- POST sheets/import-attendance {spreadsheet_id?,range?,confirm} — preview only, save via app import

## Env vars (server only, names)
MUSE_API_KEY, MUSE_API_RATE_LIMIT, GEMINI_API_KEY, GEMINI_MODEL (default gemini-2.5-flash),
GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, GOOGLE_SHEET_ID,
EXTERNAL_SUPABASE_SERVICE_ROLE_KEY (existing)
