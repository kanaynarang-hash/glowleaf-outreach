import { afterEach, describe, expect, it, vi } from "vitest";
import { allowed, send } from "../lib/mailer";

describe("mail safe-list", () => {
  it("allows every address when no safe-list is set", () => {
    expect(allowed("anyone@example.com", undefined)).toBe(true);
    expect(allowed("anyone@example.com", "")).toBe(true);
  });

  it("allows only listed addresses, ignoring case and spaces", () => {
    const list = "me@school.co, Other@Example.com";
    expect(allowed("ME@school.co", list)).toBe(true);
    expect(allowed("other@example.com", list)).toBe(true);
    expect(allowed("creator@example.com", list)).toBe(false);
  });
});

describe("mail safe-list with a whole domain", () => {
  const list = "me@gmail.example, @mesaschool.co";
  it("allows anyone at the domain and its sub-domains", () => {
    expect(allowed("a@mesaschool.co", list)).toBe(true);
    expect(allowed("A@PG27.mesaschool.co", list)).toBe(true);
    expect(allowed("me@gmail.example", list)).toBe(true);
  });
  it("does not allow look-alike domains", () => {
    expect(allowed("a@evilmesaschool.co", list)).toBe(false);
    expect(allowed("a@mesaschool.co.evil.com", list)).toBe(false);
  });
});

describe("send", () => {
  afterEach(() => {
    for (const k of ["RESEND_API_KEY", "MAIL_FROM", "MAIL_REPLY_TO", "MAIL_ALLOW"]) delete process.env[k];
    vi.unstubAllGlobals();
  });

  it("sets Reply-To so replies come back to the address that receives them", async () => {
    Object.assign(process.env, { RESEND_API_KEY: "k", MAIL_FROM: "Glowleaf <o@glowleaf.example>", MAIL_REPLY_TO: "o@glowleaf.example" });
    const f = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", f);
    await send({ to: "a@b.example", subject: "[INV-001] x", body: "hi" });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toMatchObject({ from: "Glowleaf <o@glowleaf.example>", reply_to: "o@glowleaf.example", to: ["a@b.example"] });
  });
});
