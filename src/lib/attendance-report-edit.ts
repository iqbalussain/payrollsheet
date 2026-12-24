import type { TablesInsert } from "@/integrations/supabase/external-types";
import type { TimesheetRecord } from "./payroll-data";

export interface AttendanceEditDraft {
  status: TimesheetRecord["status"];
  inTime: string;
  outTime: string;
  breakHours: string;
  overtimeHours: string;
  remarks: string;
}

function parseMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function buildAttendanceEditPayload(
  entry: TimesheetRecord,
  draft: AttendanceEditDraft,
): TablesInsert<"timesheets"> {
  const works = draft.status === "PRESENT" || draft.status === "HALF_DAY";
  let inTime: string | null = null;
  let outTime: string | null = null;
  let breakHours = 0;
  let overtimeHours = 0;

  if (works) {
    const start = parseMinutes(draft.inTime);
    const end = parseMinutes(draft.outTime);
    breakHours = Number(draft.breakHours);
    overtimeHours = Number(draft.overtimeHours);
    if (start === null || end === null || end <= start) {
      throw new Error("Enter a valid check-in and a check-out time after it.");
    }
    const shiftHours = (end - start) / 60;
    if (!Number.isFinite(breakHours) || breakHours < 0 || breakHours > shiftHours) {
      throw new Error("Break hours must be between zero and the shift duration.");
    }
    if (
      !Number.isFinite(overtimeHours) ||
      overtimeHours < 0 ||
      overtimeHours > shiftHours - breakHours
    ) {
      throw new Error("Overtime must be between zero and the hours left after the break.");
    }
    inTime = draft.inTime;
    outTime = draft.outTime;
  }

  return {
    employee_id: entry.employee_id,
    work_date: entry.work_date,
    status: draft.status,
    site: entry.site,
    project_id: entry.project_id,
    foreman: entry.foreman,
    foreman_user_id: entry.foreman_user_id,
    sort_order: entry.sort_order ?? null,
    in_time: inTime,
    out_time: outTime,
    break_hours: breakHours,
    overtime_hours: overtimeHours,
    remarks: draft.remarks.trim() || null,
  };
}
