import { Pool } from "pg";
import { emptyDB, withDefaults, type DB, type Store } from "./store";

// The whole app state is one JSON row. update() locks that row, so parallel requests (even on different serverless instances) queue up and none are lost.
export function pgStore(url: string, table = "glowleaf_state") {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error("bad table name");
  const pool = new Pool({ connectionString: url, max: 3 });
  let ready: Promise<unknown> | undefined;
  const init = () =>
    (ready ??= pool
      .query(`CREATE TABLE IF NOT EXISTS ${table} (id int PRIMARY KEY, data jsonb NOT NULL)`)
      .then(() => pool.query(`INSERT INTO ${table} (id, data) VALUES (1, $1) ON CONFLICT DO NOTHING`, [JSON.stringify(emptyDB())])));

  const store: Store & { close(): Promise<void>; drop(): Promise<void> } = {
    async update<T>(fn: (db: DB) => T): Promise<T> {
      await init();
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const db: DB = withDefaults((await c.query(`SELECT data FROM ${table} WHERE id = 1 FOR UPDATE`)).rows[0].data);
        const before = JSON.stringify(db);
        const out = fn(db);
        const after = JSON.stringify(db);
        if (after !== before) await c.query(`UPDATE ${table} SET data = $1 WHERE id = 1`, [after]); // reads (health, log, polling) write nothing
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
    drop: async () => void (await pool.query(`DROP TABLE IF EXISTS ${table}`)),
  };
  return store;
}
