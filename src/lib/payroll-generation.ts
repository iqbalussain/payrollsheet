import { sameSite } from "./multi-site-payroll";
import { canEditPayrollEmployees, isPayrollBatchFinalized } from "./payroll-editability";
import {
  attendanceSnapshot,
  type PayrollAttendanceSnapshotEntry,
} from "./payroll-attendance-refresh";
import type { PayrollBatch, PayrollLine } from "./payroll";

export function findPayrollBatchToAppend(
  batches: PayrollBatch[],
  month: string,
  site: string,
  projectId: string | null,
): PayrollBatch | undefined {
  if (!site.trim() || ["multiple sites", "all sites"].includes(site.trim().toLowerCase())) {
    return undefined;
  }

  return batches
    .filter((batch) => {
      if (
        batch.month !== month ||
        !["DRAFT", "REVIEW"].includes(batch.status) ||
        isPayrollBatchFinalized(batch) ||
        (batch.lines.length > 0 && !canEditPayrollEmployees(batch))
      ) {
        return false;
      }
      if (projectId && batch.project_id) return batch.project_id === projectId;
      if (!projectId && batch.project_id) return false;
      return sameSite(batch.site, site);
    })
    .sort(
      (a, b) =>
        b.lines.length - a.lines.length ||
        Number(b.status === "DRAFT") - Number(a.status === "DRAFT") ||
        a.id.localeCompare(b.id),
    )[0];
}

export function appendGeneratedPayrollLines(
  batch: PayrollBatch,
  generatedLines: PayrollLine[],
  currentSnapshot: PayrollAttendanceSnapshotEntry[],
): PayrollBatch {
  const employeeIds = new Set(
    batch.lines
      .map((line) => Number(line.employee_id))
      .filter((employeeId) => Number.isSafeInteger(employeeId) && employeeId > 0),
  );
  const additions: PayrollLine[] = [];
  let nextSortOrder =
    batch.lines.reduce(
      (last, line, index) =>
        Math.max(last, Number.isFinite(Number(line.sort_order)) ? Number(line.sort_order) : index),
      -1,
    ) + 1;

  for (const line of generatedLines) {
    const employeeId = Number(line.employee_id);
    if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
      throw new Error("Generated payroll line has an invalid employee ID.");
    }
    if (employeeIds.has(employeeId)) continue;
    employeeIds.add(employeeId);
    additions.push({ ...line, sort_order: nextSortOrder++ });
  }

  const addedEmployeeIds = new Set(additions.map((line) => Number(line.employee_id)));
  const previousSnapshot = (batch.attendance_snapshot ?? []).filter(
    (entry) => !addedEmployeeIds.has(entry.employee_id),
  );
  const addedSnapshot = currentSnapshot.filter((entry) => addedEmployeeIds.has(entry.employee_id));

  return {
    ...batch,
    lines: [...batch.lines, ...additions],
    attendance_snapshot: attendanceSnapshot([...previousSnapshot, ...addedSnapshot]),
  };
}
