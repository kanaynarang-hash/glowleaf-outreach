import type { Creator } from "./types";

export type Status = "AWAITING" | "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

export type InviteState = {
  status: Status;
  offeredFee: number; // the fee currently on the table
  agreedFee: number | null;
  counterUsed: boolean;
  clarifyUsed: boolean;
  reminderUsed: boolean;
  optedOut: boolean;
};

// What the AI reads out of a creator's reply. It never decides anything; the code below does.
// firm: false means the fee was asked as a question ("can you do 12k?"), so it is not yet a yes.
export type Intent = { kind: "accept" | "ask_fee" | "decline" | "unclear" | "optout" | "special"; fee?: number | null; firm?: boolean };

export type Action =
  | { kind: "confirm"; fee: number }
  | { kind: "counter"; fee: number }
  | { kind: "propose"; fee: number }
  | { kind: "clarify" }
  | { kind: "reminder" }
  | { kind: "decline" }
  | { kind: "escalate" };

type Result = { state: InviteState; actions: Action[] };

export const start = (c: Creator): InviteState => ({
  status: "AWAITING",
  offeredFee: c.standardFee,
  agreedFee: null,
  counterUsed: false,
  clarifyUsed: false,
  reminderUsed: false,
  optedOut: false,
});

const done = (s: InviteState) => s.status !== "AWAITING";

export function onReply(s: InviteState, c: Creator, intent: Intent): Result {
  if (done(s)) return { state: s, actions: [] };
  // A "yes" that names its own fee is an ask, so a fee above the max can never be confirmed by accident.
  const kind = intent.kind === "accept" && intent.fee != null ? "ask_fee" : intent.kind;

  switch (kind) {
    case "optout":
      return { state: { ...s, status: "DECLINED", optedOut: true }, actions: [] };
    case "special":
      return { state: { ...s, status: "ESCALATED" }, actions: [{ kind: "escalate" }] };
    case "decline":
      return { state: { ...s, status: "DECLINED" }, actions: [{ kind: "decline" }] };
    case "accept":
      return { state: { ...s, status: "CONFIRMED", agreedFee: s.offeredFee }, actions: [{ kind: "confirm", fee: s.offeredFee }] };
    case "ask_fee": {
      const fee = intent.fee;
      if (fee == null || !(fee > 0)) return onReply(s, c, { kind: "unclear" });
      if (fee <= c.maxFee && intent.firm === false) return { state: { ...s, offeredFee: fee }, actions: [{ kind: "propose", fee }] };
      if (fee <= c.maxFee) return { state: { ...s, status: "CONFIRMED", agreedFee: fee, offeredFee: fee }, actions: [{ kind: "confirm", fee }] };
      if (s.counterUsed) return { state: { ...s, status: "DECLINED" }, actions: [{ kind: "decline" }] };
      return { state: { ...s, counterUsed: true, offeredFee: c.maxFee }, actions: [{ kind: "counter", fee: c.maxFee }] };
    }
    default: // unclear
      if (s.clarifyUsed) return { state: { ...s, status: "DECLINED" }, actions: [{ kind: "decline" }] };
      return { state: { ...s, clarifyUsed: true }, actions: [{ kind: "clarify" }] };
  }
}

export function onTimeout(s: InviteState): Result {
  if (done(s)) return { state: s, actions: [] };
  if (s.reminderUsed) return { state: { ...s, status: "NO_RESPONSE" }, actions: [] };
  return { state: { ...s, reminderUsed: true }, actions: [{ kind: "reminder" }] };
}
