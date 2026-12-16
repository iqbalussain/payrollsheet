import { useMemo, useState } from "react";
import { FileDown, History } from "lucide-react";
import {
  employeeRows,
  payrollMonthCount,
  fmt,
  lineBalance,
  lineGross,
  monthLabel,
  advanceCarryForward,
  nextPayrollMonth,
  type AdvanceTx,
  rowTotals,
  toNum,
  type Employee,
  type PayrollBatch,
} from "@/lib/payroll";
import { downloadSlips } from "@/lib/slip-pdf";
import {
  buildWorkerAdvancePassbook,
  summarizeWorkerSalaryRows,
  workerPassbookDateLabel,
} from "@/lib/worker-statement";
import { downloadWorkerStatements, type WorkerStatementInput } from "@/lib/worker-statement-pdf";
import { NewAdvanceValue } from "./NewAdvanceValue";
import { btnGold, btnOutline, card, select } from "./ui";

interface Props {
  employees: Employee[];
  batches: PayrollBatch[];
  advances: AdvanceTx[];
  notify: (message: string, tone?: "ok" | "warn") => void;
}

function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, monthNumber!, 0)).toISOString().slice(0, 10);
}

function deductionSummary(food: number, advance: number, other: number) {
  return `Food ${fmt(food)} · Advance repaid ${fmt(advance)} · Other ${fmt(other)} OMR`;
}

export function HistoryTab({ employees, batches, advances, notify }: Props) {
  const [employeeId, setEmployeeId] = useState("");

  const employee = employees.find((e) => String(e.id) === employeeId) || null;
  const rows = useMemo(
    () => (employee ? employeeRows(batches, employee.id) : []),
    [batches, employee],
  );
  const salaryMonths = useMemo(() => summarizeWorkerSalaryRows(rows), [rows]);
  const totals = rowTotals(rows);
  const asOf = new Date().toISOString().slice(0, 10);
  const passbook = useMemo(
    () =>
      employee
        ? buildWorkerAdvancePassbook(employee.id, batches, advances, asOf)
        : null,
    [employee, batches, advances, asOf],
  );
  const empAdvances = employee
    ? advances
        .filter((a) => String(a.employee_id) === String(employee.id))
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];

  const statementForMonth = (salary: (typeof salaryMonths)[number]): WorkerStatementInput => {
    if (!employee) throw new Error("Select an employee before generating a worker statement.");
    return {
      employee,
      salary,
      passbook: buildWorkerAdvancePassbook(
        employee.id,
        batches,
        advances,
        lastDayOfMonth(salary.month),
      ),
    };
  };

  const exportAll = async () => {
    if (!employee) return;
    try {
      await downloadSlips(
        rows.map((row) => ({
          employee,
          month: row.month,
          row,
          carriedForward: advanceCarryForward(employee.id, row.month, batches, advances),
          outstandingAdvance: passbook?.remaining ?? 0,
        })),
      );
      notify("Detailed salary slips downloaded.");
    } catch (error) {
      console.error("Unable to generate detailed salary slips.", error);
      notify(
        error instanceof Error ? error.message : "Unable to generate detailed salary slips.",
        "warn",
      );
    }
  };

  const exportWorkerStatements = async () => {
    if (!employee) return;
    try {
      await downloadWorkerStatements(salaryMonths.map(statementForMonth));
      notify("Worker statement PDF(s) downloaded.");
    } catch (error) {
      console.error("Unable to generate worker statements.", error);
      notify(
        error instanceof Error ? error.message : "Unable to generate worker statements.",
        "warn",
      );
    }
  };

  const downloadMonthStatement = async (salary: (typeof salaryMonths)[number]) => {
    try {
      await downloadWorkerStatements([statementForMonth(salary)]);
      notify(`Worker statement for ${monthLabel(salary.month)} downloaded.`);
    } catch (error) {
      console.error("Unable to generate worker statement.", error);
      notify(
        error instanceof Error ? error.message : "Unable to generate worker statement.",
        "warn",
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className={card + " flex flex-col gap-3 p-4 sm:flex-row sm:items-center"}>
        <div className="flex-1">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Employee
          </label>
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className={select + " sm:w-80"}
          >
            <option value="">Select an employee…</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} — ID {e.id_number || e.id} — {e.trade}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button onClick={exportWorkerStatements} disabled={!salaryMonths.length} className={btnGold}>
            <FileDown size={16} /> Download worker statements
          </button>
          <button onClick={exportAll} disabled={!rows.length} className={btnOutline}>
            <FileDown size={16} /> Download detailed slips
          </button>
        </div>
      </div>

      {!employee && (
        <div className={card + " flex flex-col items-center gap-2 p-12 text-slate-400"}>
          <History size={26} />
          <p className="text-sm">Select an employee to see their month-by-month payroll history.</p>
        </div>
      )}

      {employee && passbook && (
        <>
          <section
            className="grid gap-3 sm:grid-cols-2"
            aria-label={`${employee.name} separate salary and loan balances`}
          >
            <div className={`${card} border-emerald-200 bg-emerald-50/60 p-4`}>
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                Unpaid salary — company owes you
              </p>
              <strong className="mt-1 block text-2xl font-extrabold tabular-nums text-emerald-900">
                {fmt(totals.balance)} OMR
              </strong>
              <p className="mt-1 text-xs text-emerald-900/80">
                Total unpaid salary across recorded months. This is not reduced by your loan.
              </p>
            </div>
            <div className={`${card} border-amber-200 bg-amber-50/70 p-4`}>
              <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                Remaining loan — you owe the company
              </p>
              <strong className="mt-1 block text-2xl font-extrabold tabular-nums text-amber-950">
                {fmt(passbook.remaining)} OMR
              </strong>
              <p className="mt-1 text-xs text-amber-950/80">
                Advance balance after repayments recorded through {asOf}.
              </p>
            </div>
          </section>

          <section className={card + " overflow-hidden"} aria-labelledby="advance-passbook-title">
            <div className="border-b border-border bg-navy-soft/60 px-4 py-3">
              <h2 id="advance-passbook-title" className="font-bold text-navy">
                Advance Loan Passbook
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Loan taken minus repayments equals the remaining loan. This is separate from unpaid salary.
              </p>
            </div>
            <div className="grid gap-2 border-b border-border p-3 sm:grid-cols-3">
              {[
                { label: "Total loan issued", value: passbook.totalIssued },
                { label: "Total repaid", value: passbook.totalRepaid },
                { label: "Remaining loan", value: passbook.remaining },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">{item.label}</p>
                  <strong className="text-lg tabular-nums text-navy">{fmt(item.value)} OMR</strong>
                </div>
              ))}
            </div>
            {passbook.entries.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">
                No advances issued or repayments recorded.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5">Date / month</th>
                        <th className="px-4 py-2.5">Activity</th>
                        <th className="px-4 py-2.5">Reason</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {passbook.entries.map((entry, index) => (
                        <tr
                          key={`${entry.date}-${entry.type}-${index}`}
                          className="border-b border-border last:border-0"
                        >
                          <td className="px-4 py-2.5 font-medium text-slate-700">
                            {workerPassbookDateLabel(entry)}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-navy">
                            {entry.type === "issued" ? "Loan taken" : "Repaid from salary"}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{entry.description}</td>
                          <td
                            className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                              entry.type === "repaid" ? "text-emerald-700" : "text-amber-800"
                            }`}
                          >
                            {entry.type === "repaid" ? "− " : "+ "}
                            {fmt(entry.amount)} OMR
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="space-y-2 p-3 sm:hidden">
                  {passbook.entries.map((entry, index) => (
                    <div
                      key={`${entry.date}-${entry.type}-${index}`}
                      className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-navy">
                          {entry.type === "issued" ? "Loan taken" : "Repaid from salary"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {workerPassbookDateLabel(entry)} · {entry.description}
                        </p>
                      </div>
                      <strong
                        className={`shrink-0 text-sm tabular-nums ${
                          entry.type === "repaid" ? "text-emerald-700" : "text-amber-800"
                        }`}
                      >
                        {entry.type === "repaid" ? "− " : "+ "}
                        {fmt(entry.amount)}
                      </strong>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className={card + " overflow-hidden"} aria-labelledby="salary-summary-title">
            <div className="border-b border-border bg-navy-soft/60 px-4 py-3">
              <h2 id="salary-summary-title" className="font-bold text-navy">
                Monthly Salary & Cash Given
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Simple month-by-month summary. Advance repayments are shown as salary deductions.
              </p>
            </div>
            {salaryMonths.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                No payroll records for this employee yet.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-3">Month & site</th>
                        <th className="px-3 py-3 text-right">Salary earned</th>
                        <th className="px-3 py-3 text-right">Cuts / deductions</th>
                        <th className="px-3 py-3 text-right">Cash / bank received</th>
                        <th className="px-3 py-3 text-right">Unpaid salary</th>
                        <th className="px-3 py-3 text-center">Statement</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salaryMonths.map((salary) => (
                        <tr key={salary.month} className="border-b border-border last:border-0">
                          <td className="px-3 py-3">
                            <strong className="block text-navy">{monthLabel(salary.month)}</strong>
                            <span className="text-xs text-slate-500">
                              {salary.sites.join(", ") || "—"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">
                            {fmt(salary.gross)} OMR
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            <strong className="block">{fmt(salary.totalDeductions)} OMR</strong>
                            <span className="text-[10px] text-slate-500">
                              {deductionSummary(salary.food, salary.advanceRepaid, salary.otherDeductions)}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">
                            {fmt(salary.received)} OMR
                          </td>
                          <td className="px-3 py-3 text-right font-bold tabular-nums text-emerald-800">
                            {fmt(salary.unpaid)} OMR
                          </td>
                          <td className="px-3 py-3 text-center">
                            <button
                              onClick={() => void downloadMonthStatement(salary)}
                              className={btnOutline + " px-2 py-1.5 text-xs"}
                            >
                              <FileDown size={13} /> PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="space-y-3 p-3 sm:hidden">
                  {salaryMonths.map((salary) => (
                    <article key={salary.month} className="rounded-xl border border-border p-3">
                      <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
                        <div>
                          <h3 className="font-bold text-navy">{monthLabel(salary.month)}</h3>
                          <p className="text-xs text-slate-500">{salary.sites.join(", ") || "—"}</p>
                        </div>
                        <button
                          onClick={() => void downloadMonthStatement(salary)}
                          aria-label={`Download worker statement for ${monthLabel(salary.month)}`}
                          className={btnOutline + " shrink-0 px-2 py-1.5 text-xs"}
                        >
                          <FileDown size={13} /> PDF
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 text-sm">
                        <div>
                          <p className="text-[11px] text-slate-500">Salary earned</p>
                          <strong>{fmt(salary.gross)} OMR</strong>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Cash / bank received</p>
                          <strong>{fmt(salary.received)} OMR</strong>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Cuts / deductions</p>
                          <strong>{fmt(salary.totalDeductions)} OMR</strong>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Unpaid salary</p>
                          <strong className="text-emerald-800">{fmt(salary.unpaid)} OMR</strong>
                        </div>
                      </div>
                      <p className="mt-2 border-t border-border pt-2 text-[11px] text-slate-500">
                        {deductionSummary(salary.food, salary.advanceRepaid, salary.otherDeductions)}
                      </p>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>

          <div className={`${card} border-navy/20 bg-navy p-4 text-white`}>
            <p className="text-xs font-bold uppercase tracking-wide text-white/75">Bottom line</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <p className="font-semibold">
                Salary still owed to you: <span className="text-lg">{fmt(totals.balance)} OMR</span>
              </p>
              <p className="font-semibold">
                Loan still owed by you: <span className="text-lg">{fmt(passbook.remaining)} OMR</span>
              </p>
            </div>
            <p className="mt-2 text-xs text-white/75">
              These are separate amounts. Your unpaid salary is not reduced by your remaining loan.
            </p>
          </div>

          <details className={card + " overflow-hidden"}>
            <summary className="cursor-pointer list-none px-4 py-3 font-bold text-navy">
              Detailed payroll records (office accounting)
              <span className="ml-2 text-xs font-normal text-slate-500">
                {payrollMonthCount(rows)} months · {rows.length} payroll row(s)
              </span>
            </summary>
            <section
              className="mobile-metric-grid grid grid-cols-2 gap-3 border-t border-border p-3 sm:grid-cols-3 lg:grid-cols-5"
              aria-label={`${employee.name} detailed payroll totals`}
            >
              {[
                { label: "Months recorded", value: String(payrollMonthCount(rows)) },
                { label: "Total hours", value: fmt(totals.hours) },
                { label: "Total gross", value: fmt(totals.gross) },
                { label: "Food deductions", value: fmt(totals.food) },
                { label: "Adv deductions", value: fmt(totals.prevAdv) },
                { label: "New advances", value: fmt(totals.newAdv) },
                { label: "Other deductions", value: fmt(totals.otherDeduct) },
                { label: "Total paid", value: fmt(totals.paid) },
                { label: "Salary balance", value: fmt(totals.balance) },
                { label: "Outstanding loan", value: fmt(passbook.remaining) },
              ].map((item) => (
                <div key={item.label} className={`${card} mobile-metric p-3.5`}>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {item.label}
                  </p>
                  <strong className="text-xl font-extrabold text-navy">{item.value}</strong>
                </div>
              ))}
            </section>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-xs">
                <thead>
                  <tr className="border-b border-border bg-navy-soft text-left text-[10px] font-bold uppercase tracking-wide text-slate-600">
                    <th className="px-3 py-3">Month</th>
                    <th className="px-3 py-3">Site / Foreman</th>
                    <th className="px-3 py-3 text-right">Hours</th>
                    <th className="px-3 py-3 text-right">Salary / hr</th>
                    <th className="px-3 py-3 text-right">Gross</th>
                    <th className="px-3 py-3 text-right">Food</th>
                    <th className="px-3 py-3 text-right">Adv deduction</th>
                    <th className="px-3 py-3 text-right">New adv.</th>
                    <th className="px-3 py-3 text-right">Outstanding adv.</th>
                    <th className="px-3 py-3 text-right">Other ded.</th>
                    <th className="px-3 py-3 text-right">Net</th>
                    <th className="px-3 py-3 text-right">Paid</th>
                    <th className="px-3 py-3 text-right">Balance</th>
                    <th className="px-3 py-3 text-center">Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={`${row.batchId}-${row.month}`}
                      className="border-b border-border last:border-0 hover:bg-navy-soft/50"
                    >
                      <td className="px-3 py-2.5 font-semibold text-navy">
                        {monthLabel(row.month)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {row.site || "—"} / {row.foreman || row.batchForeman || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right">{fmt(toNum(row.hours))}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(toNum(row.rate))}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{fmt(lineGross(row))}</td>
                      <td className="px-3 py-2.5 text-right text-danger">
                        {fmt(toNum(row.food_deduction))}
                      </td>
                      <td className="px-3 py-2.5 text-right text-warn">
                        {fmt(toNum(row.prev_advance))}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <NewAdvanceValue value={row.new_advance} />
                      </td>
                      <td className="px-3 py-2.5 text-right text-warn">
                        {fmt(
                          advanceCarryForward(
                            employee.id,
                            nextPayrollMonth(row.month),
                            batches,
                            advances,
                          ),
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right text-danger">
                        {fmt(toNum(row.other_deduction))}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-money">
                        {fmt(toNum(row.net_salary))}
                      </td>
                      <td className="px-3 py-2.5 text-right">{fmt(toNum(row.paid))}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {fmt(lineBalance(row))}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          onClick={() =>
                            void downloadSlips([
                              {
                                employee,
                                month: row.month,
                                row,
                                rows: rows.filter((item) => item.month === row.month),
                                carriedForward: advanceCarryForward(
                                  employee.id,
                                  row.month,
                                  batches,
                                  advances,
                                ),
                                outstandingAdvance: passbook.remaining,
                              },
                            ]).catch((error: unknown) => {
                              console.error("Unable to generate detailed salary slip.", error);
                              notify(
                                error instanceof Error
                                  ? error.message
                                  : "Unable to generate detailed salary slip.",
                                "warn",
                              );
                            })
                          }
                          className={btnOutline + " px-2 py-1 text-[11px]"}
                        >
                          <FileDown size={13} /> PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-navy-soft/70 font-bold text-navy">
                      <td className="px-3 py-2.5" colSpan={2}>
                        TOTAL
                      </td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.hours)}</td>
                      <td />
                      <td className="px-3 py-2.5 text-right">{fmt(totals.gross)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.food)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.prevAdv)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.newAdv)}</td>
                      <td className="px-3 py-2.5 text-right text-warn">{fmt(passbook.remaining)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.otherDeduct)}</td>
                      <td className="px-3 py-2.5 text-right text-money">{fmt(totals.net)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.paid)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(totals.balance)}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="border-t border-border p-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                Original advance transactions
              </p>
              {empAdvances.length === 0 ? (
                <p className="text-xs text-slate-500">No direct advance transactions.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-xs">
                    <thead>
                      <tr className="border-b border-border text-left text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {empAdvances.map((advance) => (
                        <tr key={advance.id} className="border-b border-border last:border-0">
                          <td className="px-3 py-2 font-semibold text-navy">{advance.date}</td>
                          <td className="px-3 py-2 text-right font-bold text-warn">
                            {fmt(toNum(advance.amount))}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{advance.reason || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{advance.payment_method}</td>
                          <td className="px-3 py-2 text-slate-500">{advance.notes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
