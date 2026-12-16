import { describe, expect, it } from "vitest";
import { employeeRows, type AdvanceTx, type Employee, type PayrollBatch } from "../payroll";
import {
  buildWorkerAdvancePassbook,
  summarizeWorkerSalaryRows,
} from "../worker-statement";

const employee: Employee = {
  id: 21,
  id_number: "EMP-21",
  name: "Worker Example",
  trade: "MASON",
  hourly_rate: 1,
  default_food_deduction: 0,
  status: "Active",
};

function batch(
  month: string,
  line: Partial<PayrollBatch["lines"][number]>,
  site = "Office Staff",
): PayrollBatch {
  return {
    id: `${month}-${site}`,
    month,
    site,
    foreman: "",
    lines: [
      {
        employee_id: employee.id,
        foreman: "",
        hours: 100,
        rate: 1.8,
        food_deduction: 0,
        prev_advance: 0,
        new_advance: 0,
        other_deduction: 0,
        net_salary: 180,
        paid: 180,
        ...line,
      },
    ],
    status: "PAID",
  };
}

const advances: AdvanceTx[] = [
  {
    id: "advance-1",
    employee_id: employee.id,
    date: "2026-08-31",
    amount: 300,
    reason: "VISA",
    payment_method: "Cash",
    notes: "",
  },
];

describe("worker statement data", () => {
  it("shows issued advances and payroll repayments as one chronological passbook", () => {
    const batches = [
      batch("2026-09", { prev_advance: 75 }),
      batch("2026-10", { prev_advance: 25 }),
      batch("2026-11", { prev_advance: 0 }),
    ];

    const passbook = buildWorkerAdvancePassbook(
      employee.id,
      batches,
      advances,
      "2026-11-30",
    );

    expect(passbook.entries.map(({ month, type, amount }) => [month, type, amount])).toEqual([
      ["2026-08", "issued", 300],
      ["2026-09", "repaid", 75],
      ["2026-10", "repaid", 25],
    ]);
    expect(passbook.totalIssued).toBe(300);
    expect(passbook.totalRepaid).toBe(100);
    expect(passbook.remaining).toBe(200);
  });

  it("keeps salary months concise while combining separate site rows", () => {
    const payroll = [
      batch(
        "2026-10",
        {
          hours: 100,
          gross_pay: 180,
          food_deduction: 5,
          prev_advance: 25,
          net_salary: 150,
          paid: 100,
        },
        "Office",
      ),
      batch(
        "2026-10",
        { hours: 50, gross_pay: 90, net_salary: 90, paid: 90 },
        "Site B",
      ),
    ];
    const [summary] = summarizeWorkerSalaryRows(employeeRows(payroll, employee.id));

    expect(summary).toMatchObject({
      month: "2026-10",
      sites: ["Office", "Site B"],
      gross: 270,
      food: 5,
      advanceRepaid: 25,
      otherDeductions: 0,
      totalDeductions: 30,
      received: 190,
      net: 240,
      unpaid: 50,
    });
  });
});
