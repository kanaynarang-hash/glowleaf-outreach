import { beforeEach, describe, expect, it } from "vitest";
import { makeEngine } from "../lib/engine";
import { memoryStore } from "../lib/store";
import type { Intent } from "../lib/negotiate";
import { makeXlsx } from "./helpers";

const creatorRow = (n: number) => [`C00${n}`, `Creator ${n}`, `c${n}@example.com`, "Skincare", 10000, 14000];
const inviteRow = (n: number) => [`INV-00${n}`, `C00${n}`, "Glow Serum Launch", "1 Reel", "2026-12-15", "m@example.com"];
const upload = (e: ReturnType<typeof makeEngine>, n = 1) =>
  makeXlsx({ creators: Array.from({ length: n }, (_, i) => creatorRow(i + 1)), invites: Array.from({ length: n }, (_, i) => inviteRow(i + 1)) }).then((f) => e.processUpload(f));
const DAY = 86_400_000;

let clock: number;
beforeEach(() => void (clock = 1_000_000));

describe("sending that keeps failing", () => {
  const make = (counter: { calls: number }) =>
    makeEngine({
      store: memoryStore(),
      send: async () => {
        counter.calls++;
        throw new Error("down");
      },
      classify: async () => ({ kind: "unclear" }),
      now: () => clock,
    });

  it("does not try again before the waiting time is over", async () => {
    const c = { calls: 0 };
    const e = make(c);
    await upload(e);
    expect(c.calls).toBe(1);
    await e.tick();
    await e.tick();
    expect(c.calls).toBe(1);
  });

  it("tries 3 times in all, spaced out, then reports the email as failed", async () => {
    const c = { calls: 0 };
    const e = make(c);
    await upload(e);
    clock += 31_000;
    await e.tick();
    expect(c.calls).toBe(2);
    clock += 61_000;
    await e.tick();
    expect(c.calls).toBe(3);
    clock += 10 * 60_000;
    await e.tick();
    expect(c.calls).toBe(3);
    expect(await e.health()).toMatchObject({ retryQueue: 0, failedSends: 1 });
  });
});

describe("decision log", () => {
  it("records what the reply was read as, who read it, and what the app did", async () => {
    const e = makeEngine({
      store: memoryStore(),
      send: async () => undefined,
      classify: async (_t, ctx): Promise<Intent> => {
        if (ctx.meta) ctx.meta.src = "ai";
        return { kind: "ask_fee", fee: 12000, firm: false };
      },
      now: () => clock,
    });
    await upload(e);
    await e.handleReply({ from: "c1@example.com", subject: "Re: [INV-001] x", text: "can you do 12000?" });
    const line = (await e.log()).find((l) => l.invite === "INV-001" && l.what.includes("ask_fee"));
    expect(line?.what).toMatch(/ai.*ask_fee.*12000.*propose/);
  });
});

describe("AI usage and the daily cap", () => {
  const make = (allowedSeen: (boolean | undefined)[]) =>
    makeEngine({
      store: memoryStore(),
      send: async () => undefined,
      classify: async (_t, ctx): Promise<Intent> => {
        allowedSeen.push(ctx.aiAllowed);
        if (ctx.meta) Object.assign(ctx.meta, ctx.aiAllowed === false ? { src: "capped" } : { src: "ai", tokensIn: 100, tokensOut: 10 });
        return { kind: "unclear" };
      },
      now: () => clock,
      aiDailyCap: 2,
    });
  const replyTo = (e: ReturnType<typeof make>, n: number) => e.handleReply({ from: `c${n}@example.com`, subject: `Re: [INV-00${n}] x`, text: "hmm" });

  it("counts calls and tokens, and stops AI calls once the cap is reached", async () => {
    const seen: (boolean | undefined)[] = [];
    const e = make(seen);
    await upload(e, 3);
    for (const n of [1, 2, 3]) await replyTo(e, n);
    expect(seen).toEqual([true, true, false]);
    expect(await e.health()).toMatchObject({ aiCallsToday: 2, tokensInToday: 200, tokensOutToday: 20, aiCap: 2, aiCapReached: true });
  });

  it("starts the count again on a new day", async () => {
    const e = make([]);
    await upload(e, 2);
    await replyTo(e, 1);
    clock += DAY + 1000;
    expect(await e.health()).toMatchObject({ aiCallsToday: 0, aiCapReached: false });
  });
});

describe("keeping personal data", () => {
  it("deletes creators, invitations and logged mail after 30 days but keeps the opt-out list", async () => {
    const e = makeEngine({ store: memoryStore(), send: async () => undefined, classify: async (t) => (t === "stop" ? { kind: "optout" } : { kind: "accept" }), now: () => clock });
    await upload(e, 2);
    await e.handleReply({ from: "c1@example.com", subject: "Re: [INV-001] x", text: "stop" });
    await e.handleReply({ from: "c2@example.com", subject: "Re: [INV-002] x", text: "yes" });
    expect((await e.outbox()).length).toBeGreaterThan(0);
    clock += 31 * DAY;
    await e.tick();
    expect(await e.outbox()).toEqual([]);
    expect(await e.health()).toMatchObject({ batches: 0 });
    await upload(e, 1);
    expect((await e.outbox()).filter((m) => m.to === "c1@example.com")).toHaveLength(0);
  });
});

describe("the same reply arriving twice", () => {
  it("is handled once when it carries the same message id", async () => {
    let calls = 0;
    const e = makeEngine({ store: memoryStore(), send: async () => undefined, classify: async () => (calls++, { kind: "ask_fee", fee: 12000, firm: false }), now: () => clock });
    await upload(e);
    const msg = { from: "c1@example.com", subject: "Re: [INV-001] x", text: "can you do 12000?", messageId: "<abc@mail>" };
    await e.handleReply(msg);
    const before = (await e.outbox()).length;
    expect(await e.handleReply(msg)).toMatchObject({ handled: true, duplicate: true });
    expect(calls).toBe(1);
    expect((await e.outbox()).length).toBe(before);
  });
});

describe("a reply when saving fails part way", () => {
  it("is handled when the sender tries again with the same message id", async () => {
    const inner = memoryStore();
    let fail = false;
    let calls = 0;
    const e = makeEngine({
      store: { update: (fn) => (fail && ++calls === 2 ? Promise.reject(new Error("db down")) : inner.update(fn)) },
      send: async () => undefined,
      classify: async () => ({ kind: "ask_fee", fee: 12000, firm: false }),
      now: () => clock,
    });
    await upload(e);
    const msg = { from: "c1@example.com", subject: "Re: [INV-001] x", text: "can you do 12000?", messageId: "<abc@mail>" };
    fail = true;
    await expect(e.handleReply(msg)).rejects.toThrow("db down");
    fail = false;
    expect(await e.handleReply(msg)).toEqual({ handled: true });
    expect((await e.outbox()).some((m) => /reply yes/i.test(m.body))).toBe(true);
  });
});

describe("the AI cap with replies arriving together", () => {
  const run = async (cap: number, n: number) => {
    const seen: (boolean | undefined)[] = [];
    const e = makeEngine({
      store: memoryStore(),
      send: async () => undefined,
      classify: async (_t, ctx): Promise<Intent> => {
        seen.push(ctx.aiAllowed);
        await new Promise((r) => setTimeout(r, 5)); // a slow model: the others arrive meanwhile
        if (ctx.meta) ctx.meta.src = ctx.aiAllowed ? "ai" : "capped";
        return { kind: "unclear" };
      },
      now: () => clock,
      aiDailyCap: cap,
    });
    await upload(e, n);
    await Promise.all(Array.from({ length: n }, (_, i) => e.handleReply({ from: `c${i + 1}@example.com`, subject: `Re: [INV-00${i + 1}] x`, text: "hmm" })));
    return { seen, health: await e.health() };
  };

  it("lets only as many through as the cap allows", async () => {
    const { seen, health } = await run(2, 4);
    expect(seen.filter(Boolean)).toHaveLength(2);
    expect(health.aiCallsToday).toBe(2);
  });

  it("allows none when the cap is 0", async () => {
    expect((await run(0, 2)).seen).toEqual([false, false]);
  });
});
