import { describe, expect, it } from "vitest";
import {
  chunkRows,
  describeAttendanceImportError,
  matchImportSite,
  prepareAttendanceImport,
} from "../attendance-import-save";
import type { AttendanceImportRecord } from "../attendance-import";

const projects = [
  { id: "p1", name: "Sumail Hospital" },
  { id: "p2", name: "T-59" },
  { id: "p3", name: "IRIS" },
];

const row = (overrides: Partial<AttendanceImportRecord> = {}): AttendanceImportRecord => ({
  employeeId: 1,
  employeeName: "Sam",
  workDate: "2026-11-02",
  site: "T-59",
  foreman: "Ali",
  status: "PRESENT",
  inTime: "06:00",
  outTime: "14:00",
  breakHours: 0,
  overtimeHours: 0,
  ...overrides,
});

describe("imported attendance site matching", () => {
  it("matches a site regardless of case, spacing and punctuation", () => {
    expect(matchImportSite("  sumail hospital ", projects)?.id).toBe("p1");
    expect(matchImportSite("T 59", projects)?.id).toBe("p2");
  });

  it("never treats a partial name as a project", () => {
    expect(matchImportSite("Sumail", projects)).toBeNull();
  });

  it("refuses a name shared by two projects", () => {
    expect(matchImportSite("IRIS", [...projects, { id: "p4", name: "iris" }])).toBeNull();
  });

  it("saves the project's own name and id for matched rows", () => {
    const result = prepareAttendanceImport([row({ site: "t 59" })], projects);
    expect(result.unmatchedSites).toEqual([]);
    expect(result.payload[0]).toMatchObject({ site: "T-59", project_id: "p2" });
  });

  it("lists unmatched sites once and uses the project the user picks", () => {
    const rows = [row({ site: "Sumail" }), row({ site: "Sumail", workDate: "2026-11-03" })];
    expect(prepareAttendanceImport(rows, projects).unmatchedSites).toEqual(["Sumail"]);
    const chosen = prepareAttendanceImport(rows, projects, { Sumail: "p1" });
    expect(chosen.unmatchedSites).toEqual([]);
    expect(chosen.payload.map((item) => item.site)).toEqual(["Sumail Hospital", "Sumail Hospital"]);
  });

  it("counts rows with no site or foreman", () => {
    const result = prepareAttendanceImport([row({ site: " " }), row({ foreman: "" })], projects);
    expect(result.blankSiteRows).toBe(1);
    expect(result.blankForemanRows).toBe(1);
  });

  it("leaves rows unchanged when the project list is unavailable", () => {
    const result = prepareAttendanceImport([row({ site: "Anything" })], []);
    expect(result.unmatchedSites).toEqual([]);
    expect(result.payload[0]).toMatchObject({ site: "Anything", project_id: null });
  });
});

describe("imported attendance save", () => {
  it("splits a month into parts without losing rows", () => {
    const parts = chunkRows(Array.from({ length: 450 }, (_, index) => index), 200);
    expect(parts.map((part) => part.length)).toEqual([200, 200, 50]);
  });

  it("shows the database reason from a plain error object", () => {
    const text = describeAttendanceImportError(
      { message: "Choose an existing, unambiguous site/project before saving attendance", code: "P0001" },
      { saved: 0, total: 60 },
    );
    expect(text).toContain("Nothing was saved");
    expect(text).toContain("Pick the correct project");
    expect(text).toContain("Choose an existing, unambiguous site/project");
  });

  it("reports how many days were saved before a failure", () => {
    const text = describeAttendanceImportError(
      { message: "canceling statement due to statement timeout", code: "57014" },
      { saved: 200, total: 450 },
    );
    expect(text).toContain("200 of 450 day(s) were saved");
    expect(text).toContain("took too long");
  });
});
