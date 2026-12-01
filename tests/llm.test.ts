import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify, ruleClassify } from "../lib/classify";

const reply = (content: string | null) => ({ json: async () => ({ choices: [{ message: { content } }] }) });

describe("classify with an AI model", () => {
  beforeEach(() => {
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test/model";
  });
  afterEach(() => {
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_MODEL;
    vi.unstubAllGlobals();
  });

  it("reads a JSON answer wrapped in a code fence", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('```json\n{"kind":"ask_fee","fee":12000,"firm":false}\n```')));
    expect(await classify("Can you do twelve thousand rupees?", { offeredFee: 10000 })).toEqual({ kind: "ask_fee", fee: 12000, firm: false });
  });

  it("falls back to the plain-word rules when the model answers with nonsense", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply("I cannot help with that")));
    expect(await classify("STOP", { offeredFee: 10000 })).toEqual({ kind: "optout" });
  });

  it("falls back when the model returns nothing or an unknown kind", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(null)));
    expect((await classify("Please stop", { offeredFee: 10000 })).kind).toBe("optout");
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"kind":"confirm_deal","fee":99999}')));
    expect((await classify("yes", { offeredFee: 10000 })).kind).toBe("accept");
  });

  it("falls back when the network call fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await classify("No thanks", { offeredFee: 10000 })).kind).toBe("decline");
  });

  it("sends the reply text as data to the model, never the key in the body", async () => {
    const f = vi.fn(async (_u: string, init: { body: string }) => { void init; return reply('{"kind":"unclear"}'); });
    vi.stubGlobal("fetch", f);
    await classify("hello", { offeredFee: 10000 });
    const body = JSON.parse((f.mock.calls[0][1] as { body: string }).body);
    expect(body.model).toBe("test/model");
    expect(JSON.stringify(body)).not.toContain("test-key");
  });

  it("never lets the model override an opt-out request, even inside a yes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"kind":"accept","fee":null,"firm":false}')));
    expect((await classify("Yes 10000 works. Also please remove me from your mailing list afterwards.", { offeredFee: 10000 })).kind).toBe("optout");
  });

  it("never lets the model turn an exclusivity or reuse mention into a fee deal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"kind":"ask_fee","fee":25000,"firm":true}')));
    expect((await classify("I would love to, maybe 20k if you add exclusivity", { offeredFee: 10000 })).kind).toBe("special");
  });

  it("sends the model at most 2000 characters of the reply", async () => {
    const f = vi.fn(async (_u: string, init: { body: string }) => { void init; return reply('{"kind":"unclear"}'); });
    vi.stubGlobal("fetch", f);
    await classify("a".repeat(5000), { offeredFee: 10000 });
    const body = JSON.parse((f.mock.calls[0][1] as { body: string }).body);
    expect(body.messages[1].content).toHaveLength(2000);
  });

  it("reports who read the reply and the tokens used", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ choices: [{ message: { content: '{"kind":"unclear"}' } }], usage: { prompt_tokens: 120, completion_tokens: 8 } }) })));
    const meta: { src?: string; tokensIn?: number; tokensOut?: number } = {};
    await classify("hello", { offeredFee: 10000, meta });
    expect(meta).toEqual({ src: "ai", tokensIn: 120, tokensOut: 8 });
  });

  it("makes no AI call when the daily cap says no, and uses the plain rules", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const meta: { src?: string } = {};
    expect((await classify("No thanks", { offeredFee: 10000, aiAllowed: false, meta })).kind).toBe("decline");
    expect(f).not.toHaveBeenCalled();
    expect(meta.src).toBe("capped");
  });

  it("says it fell back when the model fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const meta: { src?: string } = {};
    await classify("No thanks", { offeredFee: 10000, meta });
    expect(meta.src).toBe("fallback");
  });

  it("treats a fee that is stated, not asked, as firm even when the model says it is not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"kind":"ask_fee","fee":12000,"firm":false}')));
    expect(await classify("12000", { offeredFee: 10000 })).toEqual({ kind: "ask_fee", fee: 12000, firm: true });
  });

  it("does not send quoted earlier mail to the model", async () => {
    const f = vi.fn(async (_u: string, init: { body: string }) => { void init; return reply('{"kind":"accept"}'); });
    vi.stubGlobal("fetch", f);
    await classify("Yes\n\nOn Mon, 30 Nov 2026, Glowleaf wrote:\n> Fee: 99999", { offeredFee: 10000 });
    const body = JSON.parse((f.mock.calls[0][1] as { body: string }).body);
    expect(body.messages[1].content).toBe("Yes");
  });

  it("keeps an answer written below the quoted mail", async () => {
    expect(ruleClassify("Hi\n\nOn Mon, 30 Nov, Glowleaf wrote:\n> Fee: 99999\nYes")).toMatchObject({ kind: "accept" });
  });

  it("does not cut the reply at a From: that is part of the sentence", async () => {
    expect(ruleClassify("Yes\nFrom: Mumbai, 12000 only")).toMatchObject({ kind: "ask_fee", fee: 12000 });
  });

  it("hides email addresses and long phone numbers from the model", async () => {
    const f = vi.fn(async (_u: string, init: { body: string }) => { void init; return reply('{"kind":"accept"}'); });
    vi.stubGlobal("fetch", f);
    await classify("Yes. Mail me at riya@example.com or call +91 9876543210", { offeredFee: 10000 });
    const sent = JSON.parse((f.mock.calls[0][1] as { body: string }).body).messages[1].content;
    expect(sent).not.toMatch(/riya|9876543210/);
    expect(sent).toContain("Yes.");
  });

  it("asks again when the reply names several fees, a range or tax, even if the model picked one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply('{"kind":"ask_fee","fee":12000,"firm":true}')));
    for (const text of ["12000 or 13000", "10k-12k", "12000 plus GST"]) expect((await classify(text, { offeredFee: 10000 })).kind).toBe("unclear");
  });
});
