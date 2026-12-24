import { createFileRoute } from "@tanstack/react-router";
import { handleMuseApi } from "@/lib/muse-api/core";
import { supabaseDb } from "@/lib/muse-api/db.server";

// Catch-all Muse API: /api/muse/*  (see docs/API.md)
async function handle({ request }: { request: Request }) {
  return handleMuseApi(request, { db: supabaseDb, env: process.env });
}
export const Route = createFileRoute("/api/muse/$")({
  server: { handlers: { GET: handle, POST: handle, PATCH: handle } },
});
