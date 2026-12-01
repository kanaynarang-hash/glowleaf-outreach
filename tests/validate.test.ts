import { describe, expect, it } from "vitest";
import { parseWorkbook } from "../lib/validate";
import { makeXlsx } from "./helpers";

const errorsOf = async (buf: Buffer) => {
  const r = await parseWorkbook(buf);
  if (r.ok) throw new Error("expected errors");
  return r.errors.join("\n");
};

describe("parseWorkbook", () => {
  it("parses a valid file into creators and invitations with numeric fees", async () => {
    const r = await parseWorkbook(await makeXlsx({}));
    if (!r.ok) throw new Error(r.errors.join(","));
    expect(r.creators[0]).toMatchObject({ id: "C001", email: "riya@example.com", standardFee: 10000, maxFee: 14000 });
    expect(r.invites[0]).toMatchObject({ id: "INV-001", creatorId: "C001", managerEmail: "manager@example.com", campaign: "Glow Serum Launch" });
  });

  it("names the missing sheet", async () => {
    expect(await errorsOf(await makeXlsx({ invites: null }))).toMatch(/Invitations/);
    expect(await errorsOf(await makeXlsx({ creators: null }))).toMatch(/Creators/);
  });

  it("flags an invitation for a creator who is not on the list", async () => {
    const buf = await makeXlsx({ invites: [["INV-002", "C999", "X", "Y", "2026-12-15", "m@example.com"]] });
    expect(await errorsOf(buf)).toMatch(/INV-002.*C999/);
  });

  it("flags a creator with no email", async () => {
    const buf = await makeXlsx({ creators: [["C001", "Riya", null, "Skincare", 10000, 14000]] });
    expect(await errorsOf(buf)).toMatch(/C001.*email/i);
  });

  it("flags an invitation with no manager email", async () => {
    const buf = await makeXlsx({ invites: [["INV-001", "C001", "X", "Y", "2026-12-15", null]] });
    expect(await errorsOf(buf)).toMatch(/INV-001.*manager/i);
  });

  it("flags a standard fee above the max fee and non-numeric fees", async () => {
    expect(await errorsOf(await makeXlsx({ creators: [["C001", "R", "r@example.com", "S", 15000, 14000]] }))).toMatch(/C001.*fee/i);
    expect(await errorsOf(await makeXlsx({ creators: [["C001", "R", "r@example.com", "S", "abc", 14000]] }))).toMatch(/C001.*fee/i);
  });

  it("flags an empty Invitations sheet and duplicate invite ids", async () => {
    expect(await errorsOf(await makeXlsx({ invites: [] }))).toMatch(/no invitations/i);
    const row = ["INV-001", "C001", "X", "Y", "2026-12-15", "m@example.com"];
    expect(await errorsOf(await makeXlsx({ invites: [row, row] }))).toMatch(/duplicate.*INV-001/i);
  });

  it("flags a duplicate creator id", async () => {
    const row = ["C001", "R", "r@example.com", "S", 10000, 14000];
    expect(await errorsOf(await makeXlsx({ creators: [row, row] }))).toMatch(/duplicate.*C001/i);
  });

  it("reports every problem at once", async () => {
    const buf = await makeXlsx({
      creators: [["C001", "R", null, "S", 10000, 14000]],
      invites: [["INV-001", "C404", "X", "Y", "2026-12-15", null]],
    });
    const msg = await errorsOf(buf);
    expect(msg).toMatch(/email/i);
    expect(msg).toMatch(/C404/);
    expect(msg).toMatch(/manager/i);
  });

  it("rejects a file that is not an Excel workbook", async () => {
    expect(await errorsOf(Buffer.from("not an excel file"))).toMatch(/excel/i);
  });
});

describe("parseWorkbook failure", () => {
  it("returns the valid manager emails so the manager can be told what is wrong", async () => {
    const buf = await makeXlsx({ creators: [["C001", "R", null, "S", 10000, 14000]] });
    const r = await parseWorkbook(buf);
    if (r.ok) throw new Error("expected errors");
    expect(r.managerEmails).toEqual(["manager@example.com"]);
  });
});

describe("parseWorkbook header variants", () => {
  it("accepts headers written with spaces, capitals or dashes", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const c = wb.addWorksheet(" creators ");
    c.addRow(["Creator ID", "Name", "Email", "Niche", "Standard Fee", "Max-Fee"]);
    c.addRow(["C001", "Riya Kapoor", "riya@example.com", "Skincare", 10000, 14000]);
    const i = wb.addWorksheet("INVITATIONS");
    i.addRow(["Invite ID", "Creator ID", "Campaign", "Deliverables", "Post Deadline", "Manager Email"]);
    i.addRow(["INV-001", "C001", "Glow", "1 Reel", "2026-12-15", "m@example.com"]);
    const r = await parseWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(r.ok).toBe(true);
  });
});

describe("parseWorkbook sheet names", () => {
  it("finds the two sheets by their columns when they are not called Creators and Invitations", async () => {
    const r = await parseWorkbook(await makeXlsx({ names: ["Sheet1", "Sheet2"] }));
    expect(r.ok).toBe(true);
  });
});

describe("parseWorkbook size limit", () => {
  const many = (n: number) => ({
    creators: Array.from({ length: n }, (_, i) => [`C${i + 1}`, `Creator ${i + 1}`, `c${i + 1}@example.com`, "Skincare", 10000, 14000]),
    invites: Array.from({ length: n }, (_, i) => [`INV-${i + 1}`, `C${i + 1}`, "Glow Serum Launch", "1 Reel", "2026-12-15", "m@example.com"]),
  });
  it("accepts 100 invitations", async () => expect((await parseWorkbook(await makeXlsx(many(100)))).ok).toBe(true));
  it("rejects 101 invitations with a clear message and sends nothing", async () => {
    const r = await parseWorkbook(await makeXlsx(many(101)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/at most 100/i);
  });
});
