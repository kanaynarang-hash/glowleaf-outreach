import { describe, expect, it } from "vitest";
import { onReply, onTimeout, start } from "../lib/negotiate";

const creator = { id: "C001", name: "Riya", email: "r@example.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 };
const kinds = (r: { actions: { kind: string }[] }) => r.actions.map((a) => a.kind);

describe("negotiation rules", () => {
  it("starts by offering the standard fee", () => {
    const s = start(creator);
    expect(s).toMatchObject({ status: "AWAITING", offeredFee: 10000, agreedFee: null });
  });

  it("confirms the standard fee when the creator says yes", () => {
    const r = onReply(start(creator), creator, { kind: "accept" });
    expect(r.state).toMatchObject({ status: "CONFIRMED", agreedFee: 10000 });
    expect(r.actions).toEqual([{ kind: "confirm", fee: 10000 }]);
  });

  it("agrees to an ask up to the max fee, including exactly the max", () => {
    expect(onReply(start(creator), creator, { kind: "ask_fee", fee: 12000 }).state).toMatchObject({ status: "CONFIRMED", agreedFee: 12000 });
    expect(onReply(start(creator), creator, { kind: "ask_fee", fee: 14000 }).state).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });

  it("counters once with the max fee when the ask is above it", () => {
    const r = onReply(start(creator), creator, { kind: "ask_fee", fee: 14001 });
    expect(r.state).toMatchObject({ status: "AWAITING", counterUsed: true, offeredFee: 14000 });
    expect(r.actions).toEqual([{ kind: "counter", fee: 14000 }]);
  });

  it("declines politely if the creator still wants more after the counter", () => {
    const s1 = onReply(start(creator), creator, { kind: "ask_fee", fee: 20000 }).state;
    const r = onReply(s1, creator, { kind: "ask_fee", fee: 18000 });
    expect(r.state.status).toBe("DECLINED");
    expect(kinds(r)).toEqual(["decline"]);
  });

  it("confirms the max fee when the creator accepts the counter", () => {
    const s1 = onReply(start(creator), creator, { kind: "ask_fee", fee: 20000 }).state;
    expect(onReply(s1, creator, { kind: "accept" }).state).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });

  it("never agrees above the max fee, however large the ask", () => {
    for (const fee of [14001, 99000, 1e9]) {
      const r = onReply(start(creator), creator, { kind: "ask_fee", fee });
      expect(r.state.agreedFee).toBeNull();
      expect(r.actions.every((a) => !("fee" in a) || (a as { fee: number }).fee <= 14000)).toBe(true);
    }
  });

  it("treats a yes that names a fee above the max as an ask, not a deal", () => {
    const r = onReply(start(creator), creator, { kind: "accept", fee: 30000 });
    expect(r.state.agreedFee).toBeNull();
    expect(r.actions).toEqual([{ kind: "counter", fee: 14000 }]);
  });

  it("escalates exclusivity or reuse asks without agreeing or refusing", () => {
    const r = onReply(start(creator), creator, { kind: "special" });
    expect(r.state.status).toBe("ESCALATED");
    expect(kinds(r)).toEqual(["escalate"]);
  });

  it("asks once for clarification, then treats a second unclear reply as a no", () => {
    const r1 = onReply(start(creator), creator, { kind: "unclear" });
    expect(kinds(r1)).toEqual(["clarify"]);
    expect(r1.state.status).toBe("AWAITING");
    const r2 = onReply(r1.state, creator, { kind: "unclear" });
    expect(r2.state.status).toBe("DECLINED");
    expect(kinds(r2)).toEqual(["decline"]);
  });

  it("declines on a no", () => {
    expect(onReply(start(creator), creator, { kind: "decline" }).state.status).toBe("DECLINED");
  });

  it("never emails again after an opt-out", () => {
    const r = onReply(start(creator), creator, { kind: "optout" });
    expect(r.state).toMatchObject({ status: "DECLINED", optedOut: true });
    expect(r.actions).toEqual([]);
  });

  it("sends one reminder, then marks no response and stops", () => {
    const t1 = onTimeout(start(creator));
    expect(kinds(t1)).toEqual(["reminder"]);
    expect(t1.state.status).toBe("AWAITING");
    const t2 = onTimeout(t1.state);
    expect(t2.state.status).toBe("NO_RESPONSE");
    expect(t2.actions).toEqual([]);
  });

  it("still takes a reply that arrives after the reminder", () => {
    const t1 = onTimeout(start(creator));
    expect(onReply(t1.state, creator, { kind: "accept" }).state.status).toBe("CONFIRMED");
  });

  it("ignores replies and timeouts once an invitation is finished", () => {
    const done = onReply(start(creator), creator, { kind: "accept" }).state;
    expect(onReply(done, creator, { kind: "ask_fee", fee: 99999 })).toEqual({ state: done, actions: [] });
    expect(onTimeout(done)).toEqual({ state: done, actions: [] });
    const gone = onTimeout(onTimeout(start(creator)).state).state;
    expect(onReply(gone, creator, { kind: "accept" })).toEqual({ state: gone, actions: [] });
  });

  it("agrees to a question about a fee within the max but waits for the creator's yes", () => {
    const r = onReply(start(creator), creator, { kind: "ask_fee", fee: 12000, firm: false });
    expect(r.state).toMatchObject({ status: "AWAITING", offeredFee: 12000, agreedFee: null });
    expect(r.actions).toEqual([{ kind: "propose", fee: 12000 }]);
    expect(onReply(r.state, creator, { kind: "accept" }).state).toMatchObject({ status: "CONFIRMED", agreedFee: 12000 });
  });

  it("still counters at the max when a question asks for more than the max", () => {
    const r = onReply(start(creator), creator, { kind: "ask_fee", fee: 20000, firm: false });
    expect(r.actions).toEqual([{ kind: "counter", fee: 14000 }]);
  });
});

