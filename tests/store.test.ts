import { describe, expect, it } from "vitest";
import { withDefaults } from "../lib/store";

describe("withDefaults (a saved state from before the newer fields existed)", () => {
  it("fills in the new fields", () => {
    expect(withDefaults({ batches: [] })).toMatchObject({ failed: [], log: [], seen: [], usage: { calls: 0 } });
  });

  it("keeps an email that was waiting to be retried and makes it due now", () => {
    const db = withDefaults({ retry: [{ to: "a@example.com", subject: "s", body: "b" }] as never });
    expect(db.retry).toEqual([{ to: "a@example.com", subject: "s", body: "b", tries: 1, nextAt: 0 }]);
  });
});
