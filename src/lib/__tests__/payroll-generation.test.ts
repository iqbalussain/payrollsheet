import { describe, expect, it } from "vitest";
import type { PayrollBatch, PayrollLine } from "../payroll";
import { appendGeneratedPayrollLines, findPayrollBatchToAppend } from "../payroll-generation";

const batch = (
  id: string,
  lines: PayrollLine[],
  overrides: Partial<PayrollBatch> = {},
): PayrollBatch => ({
  id,
  month: "2026-11",
  site: "IRIS - MOL OFFICE",
  foreman: "Foreman",
  status: "DRAFT",
  lines,
  ...overrides,
});

const line = (employeeId: number, sortOrder?: number, paid = 0): PayrollLine => ({
  employee_id: employeeId,
  foreman: "",
  hours: 0,
  rate: 0,
  food_deduction: 0,
  prev_advance: 0,
  new_advance: 0,
  other_deduction: 0,
  net_salary: 0,
  paid,
  ...(sortOrder === undefined ? {} : { sort_order: sortOrder }),
});

describe("payroll generation batch merge", () => {
  it("selects the largest editable batch for the exact site and month", () => {
    const small = batch("small", [line(1)]);
    const large = batch("large", [line(2), line(3)]);
    const otherMonth = batch("other-month", [line(4)], { month: "2026-10" });

    expect(
      findPayrollBatchToAppend([small, otherMonth, large], "2026-11", "iris - mol office", null),
    ).toBe(large);
  });

  it("does not append to finalized, fully paid, or different-project batches", () => {
    const finalized = batch("finalized", [line(1)], { status: "PAID" });
    const paidOnly = batch("paid-only", [line(2, undefined, 10)]);
    const otherProject = batch("other-project", [line(3)], { project_id: "other" });

    expect(
      findPayrollBatchToAppend(
        [finalized, paidOnly, otherProject],
        "2026-11",
        "IRIS - MOL OFFICE",
        "selected",
      ),
    ).toBeUndefined();
  });

  it("can append to a partially paid batch without changing its payment-bearing line", () => {
    const paidLine = line(1, 0, 40);
    const partiallyPaid = batch("partially-paid", [paidLine, line(2, 1)]);

    expect(findPayrollBatchToAppend([partiallyPaid], "2026-11", "IRIS - MOL OFFICE", null)).toBe(
      partiallyPaid,
    );

    const merged = appendGeneratedPayrollLines(partiallyPaid, [line(3)], []);

    expect(merged.lines[0]).toBe(paidLine);
    expect(merged.lines.map((item) => item.employee_id)).toEqual([1, 2, 3]);
  });

  it("adds only missing employees, preserving existing rows and updating only new employees' snapshots", () => {
    const previousSnapshot = [
      {
        employee_id: 1,
        work_date: "2026-11-01",
        status: "ABSENT",
        regular_hours: 0,
        overtime_hours: 0,
        site: "IRIS - MOL OFFICE",
        project_id: null,
        foreman: "",
      },
    ];
    const existing = batch("existing", [line(1, 4)], {
      attendance_snapshot: previousSnapshot,
    });
    const currentSnapshot = [
      { ...previousSnapshot[0]!, status: "PRESENT", regular_hours: 8 },
      { ...previousSnapshot[0]!, employee_id: 2, status: "PRESENT", regular_hours: 8 },
    ];

    const merged = appendGeneratedPayrollLines(
      existing,
      [line(1), line(2), line(3)],
      currentSnapshot,
    );

    expect(merged.lines).toEqual([line(1, 4), line(2, 5), line(3, 6)]);
    expect(merged.attendance_snapshot).toEqual([
      previousSnapshot[0],
      { ...currentSnapshot[1], regular_hours: 8 },
    ]);
  });

  it("rejects generated lines without a valid employee ID", () => {
    expect(() => appendGeneratedPayrollLines(batch("existing", []), [line(0)], [])).toThrow(
      "invalid employee ID",
    );
  });
});
