import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify } from "../lib/classify";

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
});

