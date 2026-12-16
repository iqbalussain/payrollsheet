import {
  advanceOutstanding,
  lineBalance,
  lineGross,
  monthLabel,
  toNum,
  type AdvanceTx,
  type HistoryRow,
  type PayrollBatch,
} from "./payroll";

export interface WorkerSalaryMonth {
  month: string;
  rows: HistoryRow[];
  sites: string[];
  gross: number;
  food: number;
  advanceRepaid: number;
  otherDeductions: number;
  totalDeductions: number;
  received: number;
  net: number;
  unpaid: number;
}

export interface WorkerPassbookEntry {
  date: string;
  displayDate: string;
  month: string;
  type: "issued" | "repaid";
  amount: number;
  description: string;
}

export interface WorkerAdvancePassbook {
  entries: WorkerPassbookEntry[];
  totalIssued: number;
  totalRepaid: number;
  remaining: number;
}

function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, monthNumber!, 0)).toISOString().slice(0, 10);
}

export function summarizeWorkerSalaryRows(rows: HistoryRow[]): WorkerSalaryMonth[] {
  const grouped = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const monthRows = grouped.get(row.month);
    if (monthRows) monthRows.push(row);
    else grouped.set(row.month, [row]);
  }

  return Array.from(grouped, ([month, monthRows]) => {
    const sites = Array.from(
      new Set(monthRows.map((row) => row.site.trim()).filter(Boolean)),
    );
    const gross = monthRows.reduce((total, row) => total + lineGross(row), 0);
    const food = monthRows.reduce((total, row) => total + toNum(row.food_deduction), 0);
    const advanceRepaid = monthRows.reduce((total, row) => total + toNum(row.prev_advance), 0);
    const otherDeductions = monthRows.reduce((total, row) => total + toNum(row.other_deduction), 0);
    const totalDeductions = food + advanceRepaid + otherDeductions;
    const net = monthRows.reduce((total, row) => total + toNum(row.net_salary), 0);
    const received = monthRows.reduce((total, row) => total + toNum(row.paid), 0);
    const unpaid = monthRows.reduce((total, row) => total + lineBalance(row), 0);

    return {
      month,
      rows: monthRows,
      sites,
      gross,
      food,
      advanceRepaid,
      otherDeductions,
      totalDeductions,
      received,
      net,
      unpaid,
    };
  }).sort((a, b) => b.month.localeCompare(a.month));
}

export function buildWorkerAdvancePassbook(
  employeeId: number | string,
  batches: PayrollBatch[],
  advances: AdvanceTx[],
  asOf = new Date().toISOString().slice(0, 10),
): WorkerAdvancePassbook {
  const cutoffMonth = asOf.slice(0, 7);
  const entries: WorkerPassbookEntry[] = advances
    .filter(
      (advance) =>
        String(advance.employee_id) === String(employeeId) &&
        Boolean(advance.date) &&
        advance.date.slice(0, 10) <= asOf,
    )
    .map((advance) => ({
      date: advance.date.slice(0, 10),
      displayDate: advance.date.slice(0, 10),
      month: advance.date.slice(0, 7),
      type: "issued",
      amount: toNum(advance.amount),
      description: advance.reason || "Advance",
    }));

  const payrollByMonth = new Map<string, { issued: number; repaid: number }>();
  for (const batch of batches) {
    if (batch.month > cutoffMonth) continue;
    for (const line of batch.lines) {
      if (String(line.employee_id) !== String(employeeId)) continue;
      const month = payrollByMonth.get(batch.month) || { issued: 0, repaid: 0 };
      month.issued += toNum(line.new_advance);
      month.repaid += toNum(line.prev_advance);
      payrollByMonth.set(batch.month, month);
    }
  }

  for (const [month, totals] of payrollByMonth) {
    const date = lastDayOfMonth(month);
    if (totals.issued !== 0) {
      entries.push({
        date,
        displayDate: monthLabel(month),
        month,
        type: "issued",
        amount: totals.issued,
        description: "Advance added to payroll",
      });
    }
    if (totals.repaid !== 0) {
      entries.push({
        date,
        displayDate: monthLabel(month),
        month,
        type: "repaid",
        amount: totals.repaid,
        description: "Repaid from salary",
      });
    }
  }

  entries.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.type === b.type ? 0 : a.type === "issued" ? -1 : 1),
  );

  const totalIssued = entries
    .filter((entry) => entry.type === "issued")
    .reduce((total, entry) => total + entry.amount, 0);
  const totalRepaid = entries
    .filter((entry) => entry.type === "repaid")
    .reduce((total, entry) => total + entry.amount, 0);

  return {
    entries,
    totalIssued,
    totalRepaid,
    remaining: advanceOutstanding(employeeId, batches, advances, asOf),
  };
}

export function workerPassbookDateLabel(entry: WorkerPassbookEntry) {
  return entry.displayDate;
}
