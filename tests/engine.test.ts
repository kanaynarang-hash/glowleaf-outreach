import { beforeEach, describe, expect, it } from "vitest";
import { makeEngine } from "../lib/engine";
import { memoryStore } from "../lib/store";
import type { Intent } from "../lib/negotiate";
import type { Mail } from "../lib/emails";
import { makeXlsx } from "./helpers";

const creatorRow = (n: number, email = `c${n}@example.com`) => [`C00${n}`, `Creator ${n}`, email, "Skincare", 10000, 14000];
const inviteRow = (n: number, mgr = "m@example.com") => [`INV-00${n}`, `C00${n}`, "Glow Serum Launch", "1 Reel", "2026-12-15", mgr];

// Replies are read from a tiny table so the tests need no AI.
const table: Record<string, Intent> = {
  yes: { kind: "accept" },
  "20000": { kind: "ask_fee", fee: 20000 },
  "12000": { kind: "ask_fee", fee: 12000 },
  no: { kind: "decline" },
  exclusive: { kind: "special" },
  stop: { kind: "optout" },
};

let sent: Mail[];
let clock: number;
let engine: ReturnType<typeof makeEngine>;
const reply = (n: number, text: string, from = `c${n}@example.com`) => engine.handleReply({ from, subject: `Re: [INV-00${n}] Collaboration offer`, text });
const subjects = () => sent.map((m) => m.subject);

beforeEach(() => {
  sent = [];
  clock = 1_000_000;
  engine = makeEngine({
    store: memoryStore(),
    send: async (m) => void sent.push(m),
    classify: async (text) => table[text] ?? { kind: "unclear" },
    now: () => clock,
    reminderAfterSec: 600,
  });
});

describe("engine", () => {
  it("emails each creator an offer starting with the invite ID", async () => {
    const r = await engine.processUpload(await makeXlsx({ creators: [creatorRow(1), creatorRow(2)], invites: [inviteRow(1), inviteRow(2)] }));
    expect(r.ok).toBe(true);
    expect(subjects().map((s) => s.slice(0, 9))).toEqual(["[INV-001]", "[INV-002]"]);
    expect(sent.map((m) => m.to)).toEqual(["c1@example.com", "c2@example.com"]);
  });

  it("tells the manager what is wrong and sends nothing to creators", async () => {
    const r = await engine.processUpload(await makeXlsx({ creators: [creatorRow(1, "")], invites: [inviteRow(1)] }));
    expect(r.ok).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("m@example.com");
    expect(sent[0].body).toMatch(/C001.*email/i);
  });

  it("runs four invitations to the end and sends exactly one summary", async () => {
    await engine.processUpload(await makeXlsx({ creators: [1, 2, 3, 4].map((n) => creatorRow(n)), invites: [1, 2, 3, 4].map((n) => inviteRow(n)) }));
    await reply(1, "12000");
    await reply(2, "no");
    await reply(4, "exclusive");
    expect(subjects().filter((s) => s === "Creator outreach summary")).toHaveLength(0);
    clock += 601_000;
    await engine.tick(); // reminder to creator 3
    clock += 601_000;
    await engine.tick(); // creator 3 gives up
    const summaries = sent.filter((m) => m.subject === "Creator outreach summary");
    expect(summaries).toHaveLength(1);
    expect(summaries[0].body.split("\n")).toEqual(["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"]);
    await engine.tick();
    expect(sent.filter((m) => m.subject === "Creator outreach summary")).toHaveLength(1);
  });

  it("emails the manager with the exact escalation subject and nothing to the creator", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(4)].map((r) => ["C004", ...r.slice(1)]), invites: [["INV-004", "C004", "X", "1 Reel", "2026-12-15", "m@example.com"]] }));
    sent.length = 0;
    await engine.handleReply({ from: "c4@example.com", subject: "Re: [INV-004] offer", text: "exclusive" });
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["m@example.com", "ESCALATION [INV-004]"]].concat([["m@example.com", "Creator outreach summary"]]));
  });

  it("counters once with the max fee", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    sent.length = 0;
    await reply(1, "20000");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("14000");
    expect(sent[0].body).not.toContain("20000");
  });

  it("never emails a creator again after they opt out, even in a later upload", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    await reply(1, "stop");
    sent.length = 0;
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    expect(sent.filter((m) => m.to === "c1@example.com")).toHaveLength(0);
    expect(sent.find((m) => m.subject === "Creator outreach summary")?.body).toBe("INV-001 | DECLINED | -");
  });

  it("ignores a reply that matches no invitation", async () => {
    sent.length = 0;
    expect(await engine.handleReply({ from: "x@example.com", subject: "hello", text: "yes" })).toEqual({ handled: false });
    expect(sent).toHaveLength(0);
  });

  it("applies a reply to the newest upload when two uploads reuse an invite ID", async () => {
    const file = await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] });
    await engine.processUpload(file);
    await engine.processUpload(file);
    sent.length = 0;
    await reply(1, "yes");
    const summaries = sent.filter((m) => m.subject === "Creator outreach summary");
    expect(summaries).toHaveLength(1);
    expect(summaries[0].body).toBe("INV-001 | CONFIRMED | 10000");
  });

  it("does nothing on a tick before the reminder time", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    sent.length = 0;
    clock += 599_000;
    await engine.tick();
    expect(sent).toHaveLength(0);
  });

  it("honours an opt-out that arrives after the invitation was settled", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    await reply(1, "yes");
    await reply(1, "stop");
    sent.length = 0;
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    expect(sent.filter((m) => m.to === "c1@example.com")).toHaveLength(0);
  });

  it("closes every waiting invitation of a creator who opts out", async () => {
    await engine.processUpload(
      await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1), ["INV-009", "C001", "Second", "1 Reel", "2026-12-20", "m@example.com"]] }),
    );
    await reply(1, "stop");
    sent.length = 0;
    clock += 601_000;
    await engine.tick();
    expect(sent.filter((m) => m.to === "c1@example.com")).toHaveLength(0);
    const summary = sent.find((m) => m.subject === "Creator outreach summary");
    expect(summary).toBeUndefined(); // the summary already went out when the last invitation closed
  });

  it("matches a sender written as Name <address>", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    sent.length = 0;
    await reply(1, "yes", "Creator One <C1@Example.com>");
    expect(sent.find((m) => m.subject === "Creator outreach summary")?.body).toBe("INV-001 | CONFIRMED | 10000");
  });

  it("retries an email that failed to send on the next tick", async () => {
    let fail = true;
    const out: Mail[] = [];
    const e = makeEngine({
      store: memoryStore(),
      send: async (m) => {
        if (fail && m.subject === "Creator outreach summary") throw new Error("down");
        out.push(m);
      },
      classify: async () => ({ kind: "accept" }),
      now: () => clock,
      reminderAfterSec: 600,
    });
    await e.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    await e.handleReply({ from: "c1@example.com", subject: "[INV-001]", text: "yes" });
    expect(out.some((m) => m.subject === "Creator outreach summary")).toBe(false);
    fail = false;
    clock += 31_000; // the retry waits 30 s first
    await e.tick();
    expect(out.filter((m) => m.subject === "Creator outreach summary")).toHaveLength(1);
    await e.tick();
    expect(out.filter((m) => m.subject === "Creator outreach summary")).toHaveLength(1);
  });

  it("answers a question about a fee with a proposal, then confirms on their yes", async () => {
    engine = makeEngine({ store: memoryStore(), send: async (m) => void sent.push(m), classify: async (t) => (t === "can you do 12000?" ? { kind: "ask_fee", fee: 12000, firm: false } : { kind: "accept" }), now: () => clock, reminderAfterSec: 600 });
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1)], invites: [inviteRow(1)] }));
    sent.length = 0;
    await reply(1, "can you do 12000?");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatch(/reply yes/i);
    await reply(1, "yes");
    expect(sent.find((m) => m.subject === "Creator outreach summary")?.body).toBe("INV-001 | CONFIRMED | 12000");
  });

  it("lists every email it has sent, oldest first, in the outbox", async () => {
    await engine.processUpload(await makeXlsx({ creators: [creatorRow(1), creatorRow(2)], invites: [inviteRow(1), inviteRow(2)] }));
    await reply(1, "yes");
    const box = await engine.outbox();
    expect(box.map((m) => m.subject.slice(0, 9))).toEqual(["[INV-001]", "[INV-002]", "[INV-001]"]);
    expect(box[0]).toMatchObject({ to: "c1@example.com" });
  });
});

