import type { Creator, Invite } from "./types";
import type { InviteState } from "./negotiate";
import type { Mail } from "./emails";

export type Entry = { invite: Invite; creator: Creator; state: InviteState; lastContactAt: number };
export type Batch = { id: string; createdAt: number; entries: Entry[]; summarySent: boolean };
export type Retry = Mail & { tries: number; nextAt: number };
export type Usage = { day: string; calls: number; tokensIn: number; tokensOut: number; fallbacks: number };
export type LogLine = { at: number; invite: string; what: string };
export type DB = {
  batches: Batch[];
  optOuts: string[];
  sent: (Mail & { at: number })[];
  retry: Retry[]; // emails waiting for another try
  failed: (Mail & { at: number })[]; // gave up after the last try
  log: LogLine[]; // what the app decided and why
  usage: Usage; // AI calls today
  seen: string[]; // message ids already handled
};

// update() runs fn on the whole state and saves the result, one caller at a time. fn must not wait on anything slow.
export interface Store {
  update<T>(fn: (db: DB) => T): Promise<T>;
}

export const emptyDB = (): DB => ({ batches: [], optOuts: [], sent: [], retry: [], failed: [], log: [], usage: { day: "", calls: 0, tokensIn: 0, tokensOut: 0, fallbacks: 0 }, seen: [] });

// Older saved states lack the newer fields; fill them in.
export const withDefaults = (db: Partial<DB>): DB => {
  const full = { ...emptyDB(), ...db };
  full.retry = full.retry.map((r) => ({ ...r, tries: r.tries ?? 1, nextAt: r.nextAt ?? 0 })); // mails queued by the older version are due now
  return full;
};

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
