import { jsPDF } from "jspdf";
import JSZip from "jszip";
import { fmt, monthLabel, toNum, type Employee } from "./payroll";
import {
  type WorkerAdvancePassbook,
  type WorkerSalaryMonth,
} from "./worker-statement";
import { sanitizeFilename } from "./slip-pdf";

export interface WorkerStatementInput {
  employee: Employee;
  salary: WorkerSalaryMonth;
  passbook: WorkerAdvancePassbook;
}

function money(value: number) {
  return `${fmt(value)} OMR`;
}

function statementFilename(input: WorkerStatementInput) {
  return `${sanitizeFilename(input.employee.name)} - ${sanitizeFilename(input.salary.month)} - Worker Statement.pdf`;
}

function drawSectionHeading(doc: jsPDF, title: string, y: number) {
  doc.setFillColor(232, 238, 245);
  doc.roundedRect(15, y, 180, 9, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(20, 40, 75);
  doc.text(title, 20, y + 6.2);
}

function drawPassbookRows(doc: jsPDF, input: WorkerStatementInput, startY: number) {
  let y = startY;
  const left = 18;
  const right = 192;
  const maxY = 265;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(91, 100, 110);
  doc.text("Date", left, y);
  doc.text("Activity", 62, y);
  doc.text("Amount", right, y, { align: "right" });
  y += 6;

  for (const entry of input.passbook.entries) {
    if (y > maxY) {
      doc.addPage();
      y = 20;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(20, 40, 75);
      doc.text("Advance Loan Passbook (continued)", left, y);
      y += 9;
    }

    const description =
      entry.type === "issued" ? `Loan taken - ${entry.description}` : entry.description;
    const lines = doc.splitTextToSize(description, 100);
    const rowHeight = Math.max(8, lines.length * 4.5);
    doc.setDrawColor(225, 229, 233);
    doc.line(left, y + 1, right, y + 1);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(24, 29, 35);
    doc.text(entry.displayDate, left, y + 6);
    doc.text(lines, 62, y + 6);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(entry.type === "repaid" ? 54 : 24, entry.type === "repaid" ? 125 : 29, entry.type === "repaid" ? 95 : 35);
    const sign = entry.type === "repaid" ? "− " : "+ ";
    doc.text(`${sign}${money(toNum(entry.amount))}`, right, y + 6, { align: "right" });
    y += rowHeight;
  }

  return y;
}

export async function generateWorkerStatementPDF(input: WorkerStatementInput) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { employee, salary, passbook } = input;
  const left = 15;

  doc.setFillColor(252, 253, 254);
  doc.rect(0, 0, 210, 297, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(20, 40, 75);
  doc.text("WORKER STATEMENT", left, 22);
  doc.setFontSize(12);
  doc.setTextColor(91, 100, 110);
  doc.text(`${employee.name}  ·  ${monthLabel(salary.month)}`, left, 31);

  drawSectionHeading(doc, "1. Advance Loan Passbook", 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(91, 100, 110);
  doc.text("Loan taken minus repayments shows the remaining loan.", 18, 56);
  const passbookEnd = drawPassbookRows(doc, input, 66);

  if (passbookEnd > 205) doc.addPage();
  const summaryY = passbookEnd > 205 ? 20 : Math.max(passbookEnd + 5, 85);
  doc.setFillColor(247, 249, 251);
  doc.roundedRect(15, summaryY, 180, 29, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(24, 29, 35);
  doc.text("Total loan issued", 20, summaryY + 9);
  doc.text(money(passbook.totalIssued), 190, summaryY + 9, { align: "right" });
  doc.text("Total repaid", 20, summaryY + 17);
  doc.text(`− ${money(passbook.totalRepaid)}`, 190, summaryY + 17, { align: "right" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(20, 40, 75);
  doc.text("Remaining loan", 20, summaryY + 25);
  doc.text(money(passbook.remaining), 190, summaryY + 25, { align: "right" });

  const salaryY = summaryY + 37;
  drawSectionHeading(doc, "2. Monthly Salary & Cash Given", salaryY);
  const deductionRows: Array<[string, number]> = [
    ["Food", salary.food],
    ["Advance repaid", salary.advanceRepaid],
    ["Other deductions", salary.otherDeductions],
  ];
  const details: Array<[string, string]> = [
    ["Month & site", `${monthLabel(salary.month)} - ${salary.sites.join(", ") || "—"}`],
    ["Salary earned", money(salary.gross)],
    ["Total cuts / deductions", money(salary.totalDeductions)],
    ...deductionRows
      .filter(([, amount]) => Number(amount) !== 0)
      .map(([label, amount]): [string, string] => [label, money(amount)]),
    ["Cash / bank received", money(salary.received)],
    ["Unpaid salary", money(salary.unpaid)],
  ];
  let detailY = salaryY + 16;
  doc.setFontSize(11);
  for (const [label, value] of details) {
    if (detailY > 264) {
      doc.addPage();
      detailY = 20;
    }
    doc.setDrawColor(225, 229, 233);
    doc.line(18, detailY - 3, 192, detailY - 3);
    doc.setFont("helvetica", label === "Unpaid salary" ? "bold" : "normal");
    doc.setTextColor(24, 29, 35);
    doc.text(label, 20, detailY + 2);
    doc.setFont("helvetica", "bold");
    doc.text(value, 190, detailY + 2, { align: "right" });
    detailY += 9;
  }

  const bottomY = Math.min(detailY + 3, 275);
  doc.setFillColor(20, 40, 75);
  doc.roundedRect(15, bottomY, 180, 17, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(`Unpaid salary: ${money(salary.unpaid)}`, 20, bottomY + 7);
  doc.text(`Remaining loan: ${money(passbook.remaining)}`, 20, bottomY + 14);

  return doc.output("blob");
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function downloadWorkerStatements(inputs: WorkerStatementInput[]) {
  if (!inputs.length) return;
  if (inputs.length === 1) {
    const input = inputs[0]!;
    downloadBlob(await generateWorkerStatementPDF(input), statementFilename(input));
    return;
  }

  const zip = new JSZip();
  const filenames = new Set<string>();
  for (const input of inputs) {
    let filename = statementFilename(input);
    const suffix = ".pdf";
    const base = filename.slice(0, -suffix.length);
    let duplicateNumber = 2;
    while (filenames.has(filename)) {
      filename = `${base} (${duplicateNumber})${suffix}`;
      duplicateNumber += 1;
    }
    filenames.add(filename);
    try {
      zip.file(filename, await generateWorkerStatementPDF(input));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown PDF generation error.";
      throw new Error(
        `Unable to generate worker statement for ${input.employee.name} (${input.salary.month}): ${reason}`,
        { cause: error },
      );
    }
  }
  const archive = await zip.generateAsync({ type: "blob" });
  downloadBlob(archive, `${sanitizeFilename(inputs[0]!.employee.name)} - Worker Statements.zip`);
}
