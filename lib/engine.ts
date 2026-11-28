import { creatorEmail, errorEmail, escalationEmail, summaryEmail, summaryLine, type Mail } from "./emails";
import { onReply, onTimeout, start, type Action, type Intent } from "./negotiate";
import type { Batch, DB, Entry, Store } from "./store";
import { parseWorkbook } from "./validate";

export type Deps = {
  store: Store;
  send: (m: Mail) => Promise<void>;
  classify: (text: string, ctx: { offeredFee: number }) => Promise<Intent>;
  now?: () => number;
  reminderAfterSec?: number; // silence this long earns a reminder, then the same again means no response
};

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

  // Save first, send after: a failed send never leaves the saved state half-written.
  async function flush(mails: Mail[]) {
    const at = now();
    await deps.store.update((db) => void db.sent.push(...mails.map((m) => ({ ...m, at }))));
    for (const m of mails) {
      try {
        await deps.send(m);
      } catch (err) {
        console.error("send failed", m.subject, err);
      }
    }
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
      return b;
    });
    await flush(mails);
    return { ok: true, batchId: batch.id, invites: batch.entries.length };
  }

  // Newest upload first; prefer a matching sender, but a reply that names a waiting invite is still taken.
  function findWaiting(db: DB, inviteId: string, from: string): Entry | undefined {
    const waiting = [...db.batches].reverse().flatMap((b) => b.entries.filter((e) => e.invite.id.toLowerCase() === inviteId.toLowerCase() && e.state.status === "AWAITING"));
    return waiting.find((e) => e.creator.email.toLowerCase() === from.toLowerCase()) ?? waiting[0];
  }

  async function handleReply(msg: { from: string; subject: string; text: string }): Promise<{ handled: boolean }> {
    const inviteId = msg.subject.match(/\[(INV-[^\]]+)\]/i)?.[1];
    if (!inviteId) return { handled: false };
    const offeredFee = await deps.store.update((db) => findWaiting(db, inviteId, msg.from)?.state.offeredFee);
    if (offeredFee === undefined) return { handled: false };

    // The AI reads the reply outside the save step so a slow model never blocks other updates.
    const intent = await deps.classify(msg.text, { offeredFee });

    const mails: Mail[] = [];
    const handled = await deps.store.update((db) => {
      const e = findWaiting(db, inviteId, msg.from);
      if (!e) return false;
      const r = onReply(e.state, e.creator, intent);
      e.state = r.state;
      e.lastContactAt = now();
      mails.push(...r.actions.map((a) => toMail(e, a, msg.text)));
      if (r.state.optedOut && !db.optOuts.includes(e.creator.email.toLowerCase())) db.optOuts.push(e.creator.email.toLowerCase());
      const b = db.batches.find((x) => x.entries.includes(e))!;
      mails.push(...summaries(b));
      return true;
    });
    await flush(mails);
    return { handled };
  }

  async function tick(): Promise<void> {
    const mails: Mail[] = [];
    await deps.store.update((db) => {
      for (const b of db.batches) {
        if (b.summarySent) continue;
        for (const e of b.entries) {
          if (e.state.status !== "AWAITING" || now() - e.lastContactAt < reminderMs) continue;
          const r = onTimeout(e.state);
          e.state = r.state;
          e.lastContactAt = now();
          mails.push(...r.actions.map((a) => toMail(e, a, "")));
        }
        mails.push(...summaries(b));
      }
    });
    await flush(mails);
  }

  return { processUpload, handleReply, tick };
}
