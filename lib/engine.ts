import { creatorEmail, errorEmail, escalationEmail, summaryEmail, summaryLine, type Mail } from "./emails";
import { onReply, onTimeout, start, type Action, type Intent } from "./negotiate";
import type { Ctx } from "./classify";
import { emptyDB, type Batch, type DB, type Entry, type Store } from "./store";
import { parseWorkbook } from "./validate";

export type Deps = {
  store: Store;
  send: (m: Mail) => Promise<void>;
  classify: (text: string, ctx: Ctx) => Promise<Intent>;
  now?: () => number;
  reminderAfterSec?: number; // silence this long earns a reminder, then the same again means no response
  aiDailyCap?: number; // AI calls per day; past this the plain rules read replies (default 300)
  retryBaseSec?: number; // wait before the 2nd try of a failed email; doubles for the 3rd (default 30)
  retentionDays?: number; // creator data is deleted after this many days (default 30)
};

const MAX_TRIES = 3; // sends per email in all, the first one included
const DAY = 86_400_000;

export type UploadResult = { ok: true; batchId: string; invites: number } | { ok: false; errors: string[] };

const toMail = (e: Entry, a: Action, replyText: string): Mail =>
  a.kind === "escalate" ? escalationEmail(e.invite, e.creator, replyText) : creatorEmail(e.invite, e.creator, a);

// One summary per manager once nothing in the batch is still waiting.
function summaries(b: Batch): Mail[] {
  if (b.summarySent || b.entries.some((e) => e.state.status === "AWAITING")) return [];
  b.summarySent = true;
  const managers = [...new Set(b.entries.map((e) => e.invite.managerEmail))];
  return managers.map((m) =>
    summaryEmail(m, b.entries.filter((e) => e.invite.managerEmail === m).map((e) => summaryLine(e.invite.id, e.state.status, e.state.agreedFee))),
  );
}

export function makeEngine(deps: Deps) {
  const now = deps.now ?? Date.now;
  const reminderMs = (deps.reminderAfterSec ?? 1800) * 1000;
  const aiCap = deps.aiDailyCap ?? 300;
  const retryMs = (deps.retryBaseSec ?? 30) * 1000;
  const keepMs = (deps.retentionDays ?? 30) * DAY;

  // The decision log keeps the last 500 lines: what the app did and why, for anyone checking a result later.
  const note = (db: DB, invite: string, what: string) => {
    db.log.push({ at: now(), invite, what });
    if (db.log.length > 500) db.log.splice(0, db.log.length - 500);
  };
  const usageToday = (db: DB) => {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (db.usage.day !== day) db.usage = { ...emptyDB().usage, day };
    return db.usage;
  };
  // A failed email waits (30 s, then 60 s) and is tried again; after MAX_TRIES it is listed as failed instead of retried forever.
  const requeue = (db: DB, m: Mail, tries: number) => {
    const { to, subject, body } = m;
    if (tries >= MAX_TRIES) db.failed.push({ to, subject, body, at: now() });
    else db.retry.push({ to, subject, body, tries, nextAt: now() + retryMs * 2 ** (tries - 1) });
  };

  async function deliver(mails: Mail[], optOuts: string[]) {
    const failed: Mail[] = [];
    for (const m of mails) {
      if (optOuts.includes(m.to.toLowerCase())) continue; // never email someone who opted out
      try {
        await deps.send(m);
      } catch (err) {
        console.error("send failed", m.subject, err);
        failed.push(m);
      }
    }
    return failed;
  }

  // Save first, send after: a failed send never leaves the saved state half-written, and is tried again later.
  async function flush(mails: Mail[]) {
    const at = now();
    const optOuts = await deps.store.update((db) => {
      db.sent.push(...mails.map((m) => ({ ...m, at })));
      return [...db.optOuts];
    });
    const failed = await deliver(mails, optOuts);
    if (failed.length) await deps.store.update((db) => failed.forEach((m) => requeue(db, m, 1)));
  }

  async function processUpload(file: Buffer | ArrayBuffer): Promise<UploadResult> {
    const parsed = await parseWorkbook(file);
    if (!parsed.ok) {
      await flush(parsed.managerEmails.map((m) => errorEmail(m, parsed.errors)));
      return { ok: false, errors: parsed.errors };
    }
    const mails: Mail[] = [];
    const batch = await deps.store.update((db) => {
      const b: Batch = { id: `B${db.batches.length + 1}-${now()}`, createdAt: now(), summarySent: false, entries: [] };
      for (const invite of parsed.invites) {
        const creator = parsed.creators.find((c) => c.id === invite.creatorId)!;
        const state = start(creator);
        if (db.optOuts.includes(creator.email.toLowerCase())) {
          state.status = "DECLINED";
          state.optedOut = true;
        } else mails.push(creatorEmail(invite, creator, { kind: "offer", fee: state.offeredFee }));
        b.entries.push({ invite, creator, state, lastContactAt: now() });
      }
      mails.push(...summaries(b));
      db.batches.push(b);
      note(db, "-", `upload accepted: ${b.entries.length} invitations`);
      return b;
    });
    await flush(mails);
    return { ok: true, batchId: batch.id, invites: batch.entries.length };
  }

  const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

  // Newest upload first. A waiting invitation wins; the sender should match, but a reply that names a waiting invite is still taken.
  function findEntry(db: DB, inviteId: string, from: string): Entry | undefined {
    const all = [...db.batches].reverse().flatMap((b) => b.entries.filter((e) => e.invite.id.toLowerCase() === inviteId.toLowerCase()));
    const waiting = all.filter((e) => e.state.status === "AWAITING");
    const mine = (e: Entry) => e.creator.email.toLowerCase() === addr(from);
    return waiting.find(mine) ?? waiting[0] ?? all.find(mine);
  }

  // An opt-out closes every waiting invitation for that address, in every upload.
  function optOut(db: DB, email: string, mails: Mail[]) {
    if (!db.optOuts.includes(email)) db.optOuts.push(email);
    for (const b of db.batches) {
      let touched = false;
      for (const e of b.entries)
        if (e.creator.email.toLowerCase() === email && e.state.status === "AWAITING") {
          e.state = { ...e.state, status: "DECLINED", optedOut: true };
          touched = true;
        }
      if (touched) mails.push(...summaries(b));
    }
  }

  async function handleReply(msg: { from: string; subject: string; text: string; messageId?: string }): Promise<{ handled: boolean; duplicate?: boolean }> {
    const inviteId = msg.subject.match(/\[(INV-[^\]]+)\]/i)?.[1];
    if (!inviteId) return { handled: false };
    const seen = await deps.store.update((db) => {
      const e = findEntry(db, inviteId, msg.from);
      if (!e) return undefined;
      if (msg.messageId && db.seen.includes(msg.messageId)) return "duplicate" as const;
      // The AI slot is taken here, before the slow call, so replies arriving together cannot overshoot the daily cap.
      const u = usageToday(db);
      const aiAllowed = u.calls < aiCap;
      if (aiAllowed) u.calls++;
      return { offeredFee: e.state.offeredFee, email: e.creator.email.toLowerCase(), aiAllowed };
    });
    if (!seen) return { handled: false };
    if (seen === "duplicate") return { handled: true, duplicate: true };

    // The AI reads the reply outside the save step so a slow model never blocks other updates.
    const meta: NonNullable<Ctx["meta"]> = {};
    const intent = await deps.classify(msg.text, { offeredFee: seen.offeredFee, aiAllowed: seen.aiAllowed, meta });

    const mails: Mail[] = [];
    let duplicate = false;
    await deps.store.update((db) => {
      const u = usageToday(db);
      if (seen.aiAllowed && meta.src !== "ai" && meta.src !== "fallback") u.calls = Math.max(0, u.calls - 1); // the AI was not called after all
      // The message id is saved together with the result, so a failed save lets the sender's retry through.
      if (msg.messageId) {
        if (db.seen.includes(msg.messageId)) return void (duplicate = true);
        db.seen.push(msg.messageId);
        if (db.seen.length > 1000) db.seen.shift();
      }
      if (meta.src === "fallback") u.fallbacks++;
      u.tokensIn += meta.tokensIn ?? 0;
      u.tokensOut += meta.tokensOut ?? 0;
      const read = `reply read by ${meta.src ?? "rules"} as ${intent.kind}${intent.fee ? ` ${intent.fee}` : ""}`;
      if (intent.kind === "optout") {
        note(db, inviteId, `${read} -> no more emails to this creator`);
        return optOut(db, seen.email, mails);
      }
      const e = findEntry(db, inviteId, msg.from);
      if (!e || e.state.status !== "AWAITING") return note(db, inviteId, `${read} -> ignored, already settled`);
      const r = onReply(e.state, e.creator, intent);
      e.state = r.state;
      e.lastContactAt = now();
      mails.push(...r.actions.map((a) => toMail(e, a, msg.text)));
      mails.push(...summaries(db.batches.find((x) => x.entries.includes(e))!));
      note(db, inviteId, `${read} -> ${r.actions.map((a) => a.kind).join(" + ") || "no email"}, now ${r.state.status}`);
    });
    if (duplicate) return { handled: true, duplicate: true };
    await flush(mails);
    return { handled: true };
  }

  async function tick(): Promise<void> {
    const mails: Mail[] = [];
    const { due, optOuts } = await deps.store.update((db) => {
      const t = now();
      const due = db.retry.filter((r) => r.nextAt <= t);
      db.retry = db.retry.filter((r) => r.nextAt > t);
      // Personal data is kept 30 days, then deleted. The opt-out list stays: it is what stops us emailing them again.
      const cutoff = t - keepMs;
      db.batches = db.batches.filter((b) => b.createdAt >= cutoff);
      db.sent = db.sent.filter((m) => m.at >= cutoff);
      db.failed = db.failed.filter((m) => m.at >= cutoff);
      return { due, optOuts: [...db.optOuts] };
    });
    for (const r of due) if ((await deliver([r], optOuts)).length) await deps.store.update((db) => requeue(db, r, r.tries + 1));
    await deps.store.update((db) => {
      for (const b of db.batches) {
        if (b.summarySent) continue;
        for (const e of b.entries) {
          if (e.state.status !== "AWAITING" || now() - e.lastContactAt < reminderMs) continue;
          const r = onTimeout(e.state);
          e.state = r.state;
          e.lastContactAt = now();
          mails.push(...r.actions.map((a) => toMail(e, a, "")));
          note(db, e.invite.id, r.actions.length ? "no reply: reminder sent" : "no reply again: marked NO_RESPONSE");
        }
        mails.push(...summaries(b));
      }
    });
    await flush(mails);
  }

  const outbox = () => deps.store.update((db) => db.sent.slice());
  const log = () => deps.store.update((db) => db.log.slice());
  const health = () =>
    deps.store.update((db) => {
      const u = usageToday(db);
      return {
        retryQueue: db.retry.length,
        failedSends: db.failed.length,
        aiCallsToday: u.calls,
        aiFallbacksToday: u.fallbacks,
        tokensInToday: u.tokensIn,
        tokensOutToday: u.tokensOut,
        aiCap,
        aiCapReached: u.calls >= aiCap,
        batches: db.batches.length,
        waiting: db.batches.reduce((n, b) => n + b.entries.filter((e) => e.state.status === "AWAITING").length, 0),
      };
    });

  return { processUpload, handleReply, tick, outbox, log, health };
}
