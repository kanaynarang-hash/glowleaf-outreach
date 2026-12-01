import { describe, expect, it } from "vitest";
import { ruleClassify } from "../lib/classify";

describe("ruleClassify (fallback when no AI key is set)", () => {
  const cases: [string, object][] = [
    ["Yes, happy to go ahead.", { kind: "accept" }],
    ["Sounds good, deal!", { kind: "accept" }],
    ["Can you do 12,000 instead?", { kind: "ask_fee", fee: 12000 }],
    ["I usually charge 20k for this", { kind: "ask_fee", fee: 20000 }],
    ["No thanks, not interested.", { kind: "decline" }],
    ["Please don't email me again", { kind: "optout" }],
    ["Do you want exclusivity for 3 months?", { kind: "special" }],
    ["Yes, and I will keep the rights to reuse the content in my ads", { kind: "special" }],
    ["hmm let me think about it", { kind: "unclear" }],
    ["", { kind: "unclear" }],
    ["I'm not sure", { kind: "unclear" }],
    ["No deal", { kind: "decline" }],
    ["I don't agree with that", { kind: "decline" }],
    ["No", { kind: "decline" }],
    ["Nope.", { kind: "decline" }],
    ["Never contact me again", { kind: "optout" }],
    ["Sure, but I keep the usage rights", { kind: "special" }],
    ["Yes. Call me on 9876543210", { kind: "accept" }],
    ["I charge 12k", { kind: "ask_fee", fee: 12000, firm: true }],
    ["I'll do it for 12000", { kind: "ask_fee", fee: 12000, firm: true }],
    ["Can you do 12,000 instead?", { kind: "ask_fee", fee: 12000, firm: false }],
    ["Would 13k be possible?", { kind: "ask_fee", fee: 13000, firm: false }],
    ["I don't want 15k, I want 20k", { kind: "unclear" }],
    ["My normal fee is 30k, but 10k works", { kind: "unclear" }],
    ["Somewhere between 12-15k", { kind: "unclear" }],
    ["8k per reel", { kind: "unclear" }],
    ["15k + GST", { kind: "unclear" }],
    ["12000 works but I need 50% upfront", { kind: "unclear" }],
    ["STOP", { kind: "optout" }],
    ["Please stop", { kind: "optout" }],
    ["leave me alone", { kind: "optout" }],
    ["take me off your list", { kind: "optout" }],
    ["do not send me any more mails", { kind: "optout" }],
    ["Sounds good, I can post by 20 Dec 2026", { kind: "accept" }],
    ["Sure, deadline Dec 20, 2026 works", { kind: "accept" }],
    ["I accept", { kind: "accept" }],
    ["Absolutely, count me in", { kind: "accept" }],
    ["What's the deal?", { kind: "unclear" }],
    ["Yes, but can you pay more?", { kind: "unclear" }],
    ["yes\nOn Mon, 3 Nov 2026 at 10:00, Glowleaf\n<a@b.com> wrote:\nFee: 10000", { kind: "accept" }],
    ["yes\n-----Original Message-----\nFee: 10000", { kind: "accept" }],
    // 1 Dec audit: a refusal or a conditional yes is never a deal; a polite "No problem" is not a no; asking for the contract again is not an opt-out
    ["I do not accept this offer", { kind: "decline" }],
    ["I don't accept 10000", { kind: "decline" }],
    ["We cannot agree to that fee", { kind: "decline" }],
    ["I don't accept 10000, can you do 12000?", { kind: "unclear" }],
    ["Yes, if you also pay travel expenses.", { kind: "unclear" }],
    ["I'll do 12000 if you ship the product first", { kind: "unclear" }],
    ["Happy to, provided the post goes live after Diwali", { kind: "unclear" }],
    ["12k if possible", { kind: "ask_fee", fee: 12000, firm: false }],
    ["No problem, 12000 works for me", { kind: "ask_fee", fee: 12000 }],
    ["No worries, I'm in", { kind: "accept" }],
    ["No problem, happy to go ahead", { kind: "accept" }],
    ["Can you send me the contract again?", { kind: "unclear" }],
    ["Please send me the details again", { kind: "unclear" }],
  ];
  for (const [text, want] of cases) it(`reads "${text}"`, () => expect(ruleClassify(text)).toMatchObject(want));

  it("ignores numbers and dates in quoted earlier mail", () => {
    expect(ruleClassify("Yes\n> Post by: 2026-12-05\n> Fee: 10000")).toEqual({ kind: "accept" });
  });
});
