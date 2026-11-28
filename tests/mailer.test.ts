import { describe, expect, it } from "vitest";
import { allowed } from "../lib/mailer";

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
