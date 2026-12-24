# Custom connector draft: Payroll (Muse API)
Base: https://payroll.mitcoman.com/api/muse
Auth: X-Api-Key from Secure Vault (custom.payroll). Never expose key in chat/logs.
Read freely for Seyed's questions; writes only after Seyed approves that exact action,
send confirm:true + fresh Idempotency-Key, report result + audit.
Endpoints: see API.md. Salary fields minimised; no bulk export by default.
