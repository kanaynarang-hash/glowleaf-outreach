import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { handleInbound, verifySvix } from "../lib/inbound";

const SECRET = "whsec_" + Buffer.from("test-secret-bytes").toString("base64");
const NOW = 1_800_000_000;
const sign = (id: string, ts: number, body: string) => "v1," + createHmac("sha256", Buffer.from("test-secret-bytes")).update(`${id}.${ts}.${body}`).digest("base64");
const payload = JSON.stringify({ type: "email.received", data: { email_id: "e1", from: "c@mesa.example", to: ["o@glowleaf.example"], subject: "Re: [INV-001] x" } });
const headers = (body = payload, ts = NOW) => ({ id: "msg_1", timestamp: String(ts), signature: sign("msg_1", ts, body) });

describe("verifySvix", () => {
  it("accepts a correct signature", () => expect(verifySvix(payload, headers(), SECRET, NOW)).toBe(true));
  it("rejects a changed body", () => expect(verifySvix(payload + " ", headers(), SECRET, NOW)).toBe(false));
  it("rejects a wrong secret", () => expect(verifySvix(payload, headers(), "whsec_" + Buffer.from("other").toString("base64"), NOW)).toBe(false));
  it("rejects an old timestamp", () => expect(verifySvix(payload, headers(payload, NOW - 600), SECRET, NOW)).toBe(false));
  it("rejects missing headers", () => expect(verifySvix(payload, { id: null, timestamp: null, signature: null }, SECRET, NOW)).toBe(false));
});

describe("handleInbound", () => {
  const make = (over: Partial<Parameters<typeof handleInbound>[1]> = {}) => {
    const handleReply = vi.fn(async () => ({ handled: true }));
    const fetchEmail = vi.fn(async () => ({ from: "Creator <c@mesa.example>", subject: "Re: [INV-001] x", text: "Yes please", message_id: "<m1@mail>" }));
    return { handleReply, fetchEmail, deps: { secret: SECRET, fetchEmail, handleReply, nowSec: NOW, ...over } };
  };

  it("fetches the reply text and passes it to the engine with its message id", async () => {
    const { deps, handleReply, fetchEmail } = make();
    const r = await handleInbound({ body: payload, headers: headers() }, deps);
    expect(r.status).toBe(200);
    expect(fetchEmail).toHaveBeenCalledWith("e1");
    expect(handleReply).toHaveBeenCalledWith({ from: "Creator <c@mesa.example>", subject: "Re: [INV-001] x", text: "Yes please", messageId: "<m1@mail>" });
  });

  it("refuses a request with a bad signature and does nothing", async () => {
    const { deps, handleReply, fetchEmail } = make();
    const r = await handleInbound({ body: payload, headers: { ...headers(), signature: "v1,AAAA" } }, deps);
    expect(r.status).toBe(400);
    expect(fetchEmail).not.toHaveBeenCalled();
    expect(handleReply).not.toHaveBeenCalled();
  });

  it("refuses everything when no webhook secret is configured", async () => {
    const { deps } = make({ secret: undefined });
    expect((await handleInbound({ body: payload, headers: headers() }, deps)).status).toBe(500);
  });

  it("ignores other event types", async () => {
    const { deps, handleReply } = make();
    const body = JSON.stringify({ type: "email.delivered", data: { email_id: "e2" } });
    expect((await handleInbound({ body, headers: headers(body) }, deps)).status).toBe(200);
    expect(handleReply).not.toHaveBeenCalled();
  });

  it("answers with an error so Resend sends it again when the reply cannot be fetched", async () => {
    const { deps, handleReply } = make({ fetchEmail: vi.fn(async () => { throw new Error("down"); }) });
    expect((await handleInbound({ body: payload, headers: headers() }, deps)).status).toBe(502);
    expect(handleReply).not.toHaveBeenCalled();
  });

  it("uses the text of an html-only reply", async () => {
    const { deps, handleReply } = make({ fetchEmail: vi.fn(async () => ({ from: "c@mesa.example", subject: "Re: [INV-001]", text: null, html: "<p>Yes&nbsp;please</p><br>Thanks" })) });
    await handleInbound({ body: payload, headers: headers() }, deps);
    expect((handleReply.mock.calls[0] as unknown as [{ text: string }])[0].text).toMatch(/^Yes\s+please\s+Thanks$/);
  });
});
