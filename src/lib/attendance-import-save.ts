import type { AttendanceImportRecord } from "./attendance-import";

export interface ImportProject {
  id: string;
  name: string;
}

export interface ImportTimesheetRow {
  employee_id: number;
  work_date: string;
  site: string;
  foreman: string;
  project_id: string | null;
  foreman_user_id: null;
  status: AttendanceImportRecord["status"];
  in_time: string | null;
  out_time: string | null;
  break_hours: number;
  overtime_hours: number;
  remarks: string;
}

export interface PreparedAttendanceImport {
  payload: ImportTimesheetRow[];
  /** Sheet site names that are not exactly one existing project. */
  unmatchedSites: string[];
  blankSiteRows: number;
  blankForemanRows: number;
}

/** Rows per request: each saved day also updates the worker's site history, so a full month in one request can time out. */
export const IMPORT_SAVE_CHUNK = 200;

const exactKey = (value: string) => value.trim().toLowerCase();
/** Ignores spacing and punctuation, so "T 59" finds "T-59" but "Sumail" never becomes "Sumail Hospital". */
export const looseSiteKey = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function matchImportSite(site: string, projects: ImportProject[]): ImportProject | null {
  const exact = projects.filter((project) => exactKey(project.name) === exactKey(site));
  if (exact.length === 1) return exact[0] ?? null;
  if (exact.length > 1) return null;
  const key = looseSiteKey(site);
  if (!key) return null;
  const loose = projects.filter((project) => looseSiteKey(project.name) === key);
  return loose.length === 1 ? (loose[0] ?? null) : null;
}

/**
 * Builds the rows to save. `choices` maps a sheet site name to the project id the user picked for it.
 * With no project list (it could not be loaded) rows pass through unchanged and the database decides.
 */
export function prepareAttendanceImport(
  rows: AttendanceImportRecord[],
  projects: ImportProject[],
  choices: Record<string, string> = {},
): PreparedAttendanceImport {
  const unmatched = new Set<string>();
  let blankSiteRows = 0;
  let blankForemanRows = 0;
  const payload = rows.map((row): ImportTimesheetRow => {
    const site = row.site.trim();
    const foreman = row.foreman.trim();
    if (!site) blankSiteRows += 1;
    if (!foreman) blankForemanRows += 1;
    let project: ImportProject | null = null;
    if (site && projects.length) {
      const chosen = choices[site];
      project =
        (chosen ? projects.find((candidate) => candidate.id === chosen) : undefined) ??
        matchImportSite(site, projects);
      if (!project) unmatched.add(site);
    }
    return {
      employee_id: row.employeeId,
      work_date: row.workDate,
      site: project ? project.name.trim() : site,
      foreman,
      project_id: project ? project.id : null,
      foreman_user_id: null,
      status: row.status,
      in_time: row.inTime,
      out_time: row.outTime,
      break_hours: row.breakHours,
      overtime_hours: row.overtimeHours,
      remarks: "Imported from monthly attendance file",
    };
  });
  return { payload, unmatchedSites: [...unmatched].sort(), blankSiteRows, blankForemanRows };
}

export function chunkRows<T>(rows: T[], size = IMPORT_SAVE_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < rows.length; index += size) chunks.push(rows.slice(index, index + size));
  return chunks;
}

/** Turns whatever the save threw (often a plain object, not an Error) into the real reason plus what to do. */
export function describeAttendanceImportError(
  error: unknown,
  progress: { saved: number; total: number },
): string {
  const value = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string).trim() : "");
  const message = text("message") || (typeof error === "string" ? error.trim() : "");
  const code = text("code");
  const extra = [text("details"), text("hint")].filter(Boolean).join(" · ");
  let action = "Try Save attendance again. If it fails the same way, share the details below with your administrator.";
  if (/existing, unambiguous site|matching site\/project/i.test(message))
    action = "The site on these rows is not exactly one of your projects. Pick the correct project for the site, then save again.";
  else if (code === "23502")
    action = "A required value is empty — usually the foreman or site. Fill Default site and Default foreman, upload the file again, then save.";
  else if (code === "23503")
    action = "An employee, site or foreman on these rows no longer exists. Upload the file again and re-match the rows.";
  else if (code === "23514")
    action = "One day has hours or times the system does not accept. Worked days need hours above zero; absent and weekly-off days must have none.";
  else if (code === "42501" || /permission denied|row-level security/i.test(message))
    action = "Your account is not allowed to save attendance for this site. Ask an administrator to check your role and site assignment.";
  else if (code === "57014" || /statement timeout|canceling statement/i.test(message))
    action = "The save took too long. Press Save attendance again — days already saved are kept and the rest will continue.";
  else if (code === "PGRST301" || /jwt.*expired|invalid.*jwt/i.test(message))
    action = "Your sign-in has expired. Sign in again, upload the file and save.";
  else if (code === "PGRST204" || code === "42703" || /sort_order/i.test(message))
    action = "The payroll database is missing an attendance update. An administrator can check it under Diagnostics.";
  else if (/failed to fetch|network|offline|timeout/i.test(message))
    action = "The connection dropped. Check your internet and press Save attendance again.";
  const saved =
    progress.saved > 0
      ? ` ${progress.saved} of ${progress.total} day(s) were saved before this; saving again is safe.`
      : " Nothing was saved.";
  const details = [message, extra, code ? `code ${code}` : ""].filter(Boolean).join(" · ");
  return `Could not save imported attendance.${saved} ${action}${details ? ` Details: ${details}` : ""}`;
}
