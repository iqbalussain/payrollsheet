-- Muse API audit + idempotency (apply in Supabase SQL editor / migrations, NOT auto-applied)
create table if not exists public.muse_api_audit (
  id bigint generated always as identity primary key,
  actor text not null, action text, method text, path text,
  status int, ms int, at timestamptz not null default now()
);
create table if not exists public.muse_api_idempotency (
  key text primary key, result jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.muse_api_audit enable row level security;
alter table public.muse_api_idempotency enable row level security;
-- No policies: only service_role (server) can access. Revoke anon/authenticated.
revoke all on public.muse_api_audit, public.muse_api_idempotency from anon, authenticated;
