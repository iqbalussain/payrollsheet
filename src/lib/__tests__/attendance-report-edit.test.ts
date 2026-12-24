import { describe, expect, it } from "vitest";
import type { TimesheetRecord } from "../payroll-data";
import { buildAttendanceEditPayload } from "../attendance-report-edit";

const record = {
  id: "entry",
  employee_id: 7,
  work_date: "2026-11-10",
  status: "PRESENT",
  site: "IRIS",
  project_id: "iris-id",
  foreman: "Salim",
  foreman_user_id: "salim-id",
  sort_order: 3,
  in_time: "06:00:00",
  out_time: "17:00:00",
  break_hours: 1,
  overtime_hours: 1,
  total_hours: 10,
  regular_hours: 9,
  remarks: null,
  created_at: "2026-11-10T12:00:00Z",
} as TimesheetRecord;

describe("attendance report edits", () => {
  it("changes attendance while preserving employee, date, project, foreman, and order", () => {
    expect(
      buildAttendanceEditPayload(record, {
        status: "HALF_DAY",
        inTime: "07:00",
        outTime: "12:00",
        breakHours: "0.5",
        overtimeHours: "0.5",
        remarks: " Corrected ",
      }),
    ).toEqual({
      employee_id: 7,
      work_date: "2026-11-10",
      status: "HALF_DAY",
      site: "IRIS",
      project_id: "iris-id",
      foreman: "Salim",
      foreman_user_id: "salim-id",
      sort_order: 3,
      in_time: "07:00",
      out_time: "12:00",
      break_hours: 0.5,
      overtime_hours: 0.5,
      remarks: "Corrected",
    });
  });

  it("clears shift values when changing to a non-working status", () => {
    expect(
      buildAttendanceEditPayload(record, {
        status: "ABSENT",
        inTime: "06:00",
        outTime: "17:00",
        breakHours: "1",
        overtimeHours: "1",
        remarks: "",
      }),
    ).toMatchObject({
      status: "ABSENT",
      in_time: null,
      out_time: null,
      break_hours: 0,
      overtime_hours: 0,
      remarks: null,
    });
  });

  it("rejects invalid shift times and hours", () => {
    const draft = {
      status: "PRESENT" as const,
      inTime: "17:00",
      outTime: "06:00",
      breakHours: "1",
      overtimeHours: "0",
      remarks: "",
    };
    expect(() => buildAttendanceEditPayload(record, draft)).toThrow("check-in");
    expect(() =>
      buildAttendanceEditPayload(record, {
        ...draft,
        inTime: "06:00",
        outTime: "08:00",
        breakHours: "2.5",
      }),
    ).toThrow("Break hours");
  });
});
