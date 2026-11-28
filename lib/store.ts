import type { Creator, Invite } from "./types";
import type { InviteState } from "./negotiate";
import type { Mail } from "./emails";

export type Entry = { invite: Invite; creator: Creator; state: InviteState; lastContactAt: number };
export type Batch = { id: string; createdAt: number; entries: Entry[]; summarySent: boolean };
export type DB = { batches: Batch[]; optOuts: string[]; sent: (Mail & { at: number })[]; retry: Mail[] };

// update() runs fn on the whole state and saves the result, one caller at a time. fn must not wait on anything slow.
export interface Store {
  update<T>(fn: (db: DB) => T): Promise<T>;
}

export const emptyDB = (): DB => ({ batches: [], optOuts: [], sent: [], retry: [] });

export function memoryStore(): Store {
  let db = emptyDB();
  let queue: Promise<unknown> = Promise.resolve();
  return {
    update<T>(fn: (db: DB) => T): Promise<T> {
      const run = queue.then(() => fn(db));
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
