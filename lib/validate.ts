import ExcelJS from "exceljs";
import type { Creator, Invite } from "./types";

export type ParseResult = { ok: true; creators: Creator[]; invites: Invite[] } | { ok: false; errors: string[]; managerEmails: string[] };

const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const MAX_INVITES = 100; // a campaign has 12 to 15 creators; this only stops a public upload from mailing thousands
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Excel cells can hold hyperlinks, rich text, formulas or dates; reduce them all to plain text.
function text(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return text(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("text" in v) return text(v.text as ExcelJS.CellValue);
    return "";
  }
  return String(v).trim();
}

const headerOf = (ws: ExcelJS.Worksheet) => {
  const header = new Map<string, number>();
  ws.getRow(1).eachCell((c, i) => header.set(text(c.value).toLowerCase().replace(/[\s-]+/g, "_"), i));
  return header;
};

function readSheet(wb: ExcelJS.Workbook, name: string, cols: string[], errors: string[]) {
  // Found by name first; a sheet called something else is still taken if it has all the columns.
  const ws = wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase()) ?? wb.worksheets.find((w) => cols.every((c) => headerOf(w).has(c)));
  if (!ws) {
    errors.push(`The "${name}" sheet is missing.`);
    return null;
  }
  const header = headerOf(ws);
  const missing = cols.filter((c) => !header.has(c));
  if (missing.length) {
    errors.push(`The "${name}" sheet is missing the column(s): ${missing.join(", ")}.`);
    return null;
  }
  const rows: Record<string, string>[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const rec = Object.fromEntries(cols.map((c) => [c, text(row.getCell(header.get(c)!).value)]));
    if (Object.values(rec).some(Boolean)) rows.push(rec);
  }
  return rows;
}

export async function parseWorkbook(buf: Buffer | ArrayBuffer): Promise<ParseResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as ExcelJS.Buffer);
  } catch {
    return { ok: false, errors: ["This file is not a readable Excel (.xlsx) workbook."], managerEmails: [] };
  }
  const errors: string[] = [];
  const cRows = readSheet(wb, "Creators", CREATOR_COLS, errors);
  const iRows = readSheet(wb, "Invitations", INVITE_COLS, errors);

  const creators: Creator[] = [];
  for (const r of cRows ?? []) {
    const id = r.creator_id;
    if (!id) {
      errors.push("A row on the Creators sheet has no creator_id.");
      continue;
    }
    if (creators.some((c) => c.id === id)) errors.push(`Duplicate creator ID ${id}.`);
    if (!r.email) errors.push(`Creator ${id} has no email address.`);
    else if (!EMAIL.test(r.email)) errors.push(`Creator ${id} has an invalid email address "${r.email}".`);
    const standardFee = Number(r.standard_fee.replace(/,/g, ""));
    const maxFee = Number(r.max_fee.replace(/,/g, ""));
    if (!(standardFee > 0) || !(maxFee > 0)) errors.push(`Creator ${id} has a missing or invalid fee (standard "${r.standard_fee}", max "${r.max_fee}").`);
    else if (standardFee > maxFee) errors.push(`Creator ${id}: standard fee ${standardFee} is higher than max fee ${maxFee}.`);
    creators.push({ id, name: r.name, email: r.email, niche: r.niche, standardFee, maxFee });
  }

  const invites: Invite[] = [];
  const seen = new Set<string>();
  if (iRows && iRows.length === 0) errors.push("The Invitations sheet has no invitations.");
  if (iRows && iRows.length > MAX_INVITES) errors.push(`The Invitations sheet has ${iRows.length} invitations; at most ${MAX_INVITES} are allowed in one file.`);
  for (const r of iRows ?? []) {
    const id = r.invite_id;
    if (!id) {
      errors.push("A row on the Invitations sheet has no invite_id.");
      continue;
    }
    if (seen.has(id)) errors.push(`Duplicate invite ID ${id}.`);
    seen.add(id);
    if (cRows && !creators.some((c) => c.id === r.creator_id))
      errors.push(`Invitation ${id} refers to creator "${r.creator_id}", who is not on the Creators sheet.`);
    if (!r.manager_email) errors.push(`Invitation ${id} has no manager email.`);
    else if (!EMAIL.test(r.manager_email)) errors.push(`Invitation ${id} has an invalid manager email "${r.manager_email}".`);
    invites.push({ id, creatorId: r.creator_id, campaign: r.campaign, deliverables: r.deliverables, deadline: r.post_deadline, managerEmail: r.manager_email });
  }

  const managerEmails = [...new Set((iRows ?? []).map((r) => r.manager_email).filter((e) => EMAIL.test(e)))];
  return errors.length ? { ok: false, errors, managerEmails } : { ok: true, creators, invites };
}
