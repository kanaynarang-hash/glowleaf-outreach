import ExcelJS from "exceljs";

export const CREATOR_HEADER = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const INVITE_HEADER = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

type Row = (string | number | null)[];

// Build an .xlsx in memory; pass sheets: null to leave a sheet out.
export async function makeXlsx(opts: { creators?: Row[] | null; invites?: Row[] | null; names?: [string, string] }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  if (opts.creators !== null) {
    const ws = wb.addWorksheet(opts.names?.[0] ?? "Creators");
    ws.addRow(CREATOR_HEADER);
    (opts.creators ?? [["C001", "Riya Kapoor", "riya@example.com", "Skincare", 10000, 14000]]).forEach((r) => ws.addRow(r));
  }
  if (opts.invites !== null) {
    const ws = wb.addWorksheet(opts.names?.[1] ?? "Invitations");
    ws.addRow(INVITE_HEADER);
    (opts.invites ?? [["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]]).forEach((r) => ws.addRow(r));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
