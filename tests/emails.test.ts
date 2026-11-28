import { describe, expect, it } from "vitest";
import { creatorEmail, errorEmail, escalationEmail, summaryEmail, summaryLine } from "../lib/emails";

const creator = { id: "C001", name: "Riya Kapoor", email: "riya@example.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 };
const invite = { id: "INV-001", creatorId: "C001", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", deadline: "2026-12-15", managerEmail: "m@example.com" };

describe("emails", () => {
  it("starts every creator email subject with the invite ID", () => {
    for (const a of [{ kind: "offer", fee: 10000 }, { kind: "counter", fee: 14000 }, { kind: "propose", fee: 12000 }, { kind: "confirm", fee: 12000 }, { kind: "clarify" }, { kind: "reminder" }, { kind: "decline" }] as const) {
      const m = creatorEmail(invite, creator, a);
      expect(m.subject.startsWith("[INV-001]")).toBe(true);
      expect(m.to).toBe("riya@example.com");
    }
  });

  it("puts the fee, deliverables and deadline in the offer", () => {
    const m = creatorEmail(invite, creator, { kind: "offer", fee: 10000 });
    expect(m.body).toContain("10000");
    expect(m.body).toContain("1 Reel and 2 Stories");
    expect(m.body).toContain("2026-12-15");
  });

  it("states the fee in the counter and the confirmation", () => {
    expect(creatorEmail(invite, creator, { kind: "counter", fee: 14000 }).body).toContain("14000");
    expect(creatorEmail(invite, creator, { kind: "confirm", fee: 12000 }).body).toContain("12000");
  });

  it("asks the creator to reply yes when agreeing to a fee they asked about", () => {
    const m = creatorEmail(invite, creator, { kind: "propose", fee: 12000 });
    expect(m.body).toContain("12000");
    expect(m.body).toMatch(/reply yes/i);
  });

  it("sends the escalation to the manager with the exact subject", () => {
    const m = escalationEmail({ ...invite, id: "INV-004" }, creator, "Can I keep exclusivity?");
    expect(m.subject).toBe("ESCALATION [INV-004]");
    expect(m.to).toBe("m@example.com");
    expect(m.body).toContain("Can I keep exclusivity?");
  });

  it("formats summary lines exactly", () => {
    expect(summaryLine("INV-001", "CONFIRMED", 12000)).toBe("INV-001 | CONFIRMED | 12000");
    expect(summaryLine("INV-002", "DECLINED", null)).toBe("INV-002 | DECLINED | -");
    expect(summaryLine("INV-003", "NO_RESPONSE", null)).toBe("INV-003 | NO_RESPONSE | -");
    expect(summaryLine("INV-004", "ESCALATED", null)).toBe("INV-004 | ESCALATED | -");
  });

  it("sends one summary with one line per invitation", () => {
    const m = summaryEmail("m@example.com", ["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -"]);
    expect(m.subject).toBe("Creator outreach summary");
    expect(m.body.split("\n")).toEqual(["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -"]);
  });

  it("lists every problem in the file error and says nothing was sent", () => {
    const m = errorEmail("m@example.com", ["Creator C001 has no email address.", "The \"Invitations\" sheet is missing."]);
    expect(m.body).toContain("Creator C001 has no email address.");
    expect(m.body).toContain("Invitations");
    expect(m.body).toMatch(/nothing.*sent/i);
  });
});
