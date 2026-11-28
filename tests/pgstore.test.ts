import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { pgStore } from "../lib/pgstore";

// Real database test: runs only with RUN_DB_TESTS=1 and a DATABASE_URL (env or .env.local). The Claude sandbox cannot reach Postgres directly, so run it outside the sandbox.
function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    return readFileSync(".env.local", "utf8").match(/^DATABASE_URL=(.+)$/m)?.[1];
  } catch {
    return undefined;
  }
}
const url = dbUrl();
const table = `test_state_${Date.now()}`;
const stores: ReturnType<typeof pgStore>[] = [];
const open = () => {
  const s = pgStore(url!, table);
  stores.push(s);
  return s;
};

// Each new connection to the database (Ohio) takes seconds from India, so give these tests room.
describe.skipIf(!url || !process.env.RUN_DB_TESTS)("pgStore", { timeout: 60_000 }, () => {
  afterAll(async () => {
    await stores[0]?.drop();
    await Promise.all(stores.map((s) => s.close()));
  });

  it("keeps state between separate store instances", async () => {
    await open().update((db) => void db.optOuts.push("a@example.com"));
    expect(await open().update((db) => [...db.optOuts])).toEqual(["a@example.com"]);
  });

  it("serialises parallel updates so none are lost", async () => {
    const s = open();
    await Promise.all(Array.from({ length: 10 }, (_, i) => open().update((db) => void db.optOuts.push(`p${i}`))));
    const all = await s.update((db) => db.optOuts);
    expect(all.filter((x) => x.startsWith("p"))).toHaveLength(10);
  });

  it("rolls back when the update throws", async () => {
    const s = open();
    await expect(s.update((db) => {
      db.optOuts.push("never@example.com");
      throw new Error("boom");
    })).rejects.toThrow("boom");
    expect(await s.update((db) => db.optOuts.includes("never@example.com"))).toBe(false);
  });
});
