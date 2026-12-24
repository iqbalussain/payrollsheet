// Server-only Supabase adapter. Uses existing service-role admin client (bypasses RLS),
// so every query here is column-limited and audited in core.ts. Never import client-side.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Db, Json } from "./core";

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
const EMP_COLS = "id,name,trade,status"; // no id_number / rates by default
const LINE_COLS = "id,batch_id,employee_id,month,gross_pay,net_pay,net_salary,paid,prev_advance,new_advance,advance_recovery,overtime_hours,regular_hours";

export const supabaseDb: Db = {
  async searchEmployees(q, limit) {
    const db = await admin();
    let query = db.from("employees").select(EMP_COLS).order("name").limit(limit);
    if (q) query = query.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  async payrollLines(month, site) {
    const db = await admin();
    let batchIds: string[] | undefined;
    if (site) {
      const { data } = await db.from("payroll_batches").select("id").eq("month", month).eq("site", site);
      batchIds = (data ?? []).map((b: any) => b.id);
      if (!batchIds.length) return [];
    }
    let query = db.from("payroll_lines").select(LINE_COLS).eq("month", month).limit(5000);
    if (batchIds) query = query.in("batch_id", batchIds);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  async batches(month, status) {
    const db = await admin();
    let query = db.from("payroll_batches")
      .select("id,month,site,project_id,status,approved_at,paid_at,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (month) query = query.eq("month", month);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  async attendance(month, site) {
    const db = await admin();
    const from = `${month}-01`;
    const to = `${month}-31`;
    let query = db.from("timesheets")
      .select("employee_id,work_date,site,total_hours,overtime_hours,status")
      .gte("work_date", from).lte("work_date", to).limit(10000);
    if (site) query = query.eq("site", site);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  async updateEmployee(id, patch) {
    const db = await admin();
    const { data, error } = await db.from("employees").update(patch).eq("id", id).select(EMP_COLS).single();
    if (error) throw new Error(error.message);
    return data;
  },
  async setAdvance(lineId, newAdvance) {
    const db = await admin();
    const { data, error } = await db.from("payroll_lines")
      .update({ new_advance: newAdvance }).eq("id", lineId)
      .select("id,employee_id,month,prev_advance,new_advance,advance_recovery").single();
    if (error) throw new Error(error.message);
    return data;
  },
  async markLinePaid(lineId, employeeId, amount, expectedPaid, idem) {
    const db = await admin();
    // Reuse the app's audited RPC — same path as UI payments.
    const { data, error } = await db.rpc("adjust_approved_payroll_payments", {
      p_payments: [{ payroll_line_id: lineId, employee_id: employeeId, amount,
        expected_paid: expectedPaid, payment_date: new Date().toISOString().slice(0, 10),
        payment_method: "OTHER", notes: "Recorded via Muse API", mode: "ADD" }],
      p_idempotency_key: idem,
    });
    if (error) throw new Error(error.message);
    return { duplicate: Boolean(data?.duplicate) } as Json;
  },
  async markBatchPaid(batchId) {
    const db = await admin();
    const { data, error } = await db.from("payroll_batches")
      .update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", batchId)
      .select("id,month,site,status,paid_at").single();
    if (error) throw new Error(error.message);
    return data;
  },
  async audit(entry) {
    const db = await admin();
    await db.from("muse_api_audit").insert(entry);
  },
  async idempotencyGet(key) {
    const db = await admin();
    const { data } = await db.from("muse_api_idempotency").select("result").eq("key", key).maybeSingle();
    return data?.result ?? null;
  },
  async idempotencyPut(key, result) {
    const db = await admin();
    await db.from("muse_api_idempotency").insert({ key, result });
  },
};
