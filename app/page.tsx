"use client";
import { useCallback, useEffect, useState } from "react";

type Mail = { to: string; subject: string; body: string; at: number };
type Health = { retryQueue: number; failedSends: number; aiCallsToday: number; aiFallbacksToday: number; aiCap: number; aiCapReached: boolean; waiting: number };
type LogLine = { at: number; invite: string; what: string };

// What kind of email is it? Decides the colour of the card.
function kind(m: Mail): [string, string] {
  if (m.subject.startsWith("ESCALATION")) return ["escalation", "Needs your decision"];
  if (m.subject === "Creator outreach summary") return ["summary", "Summary"];
  if (m.subject.startsWith("Creator outreach: problem")) return ["problem", "Problem with file"];
  if (m.subject.includes("Confirmed:")) return ["confirmed", "Deal confirmed"];
  if (m.subject.includes("Reminder:")) return ["reminder", "Reminder"];
  if (m.subject.includes("Collaboration offer:")) return ["offer", "Offer"];
  return ["message", "Reply"];
}

export default function Home() {
  const [result, setResult] = useState<{ ok: boolean; errors?: string[]; invites?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mails, setMails] = useState<Mail[]>([]);
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [file, setFile] = useState("");
  const [replying, setReplying] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);

  const refresh = useCallback(async () => {
    const get = async (u: string) => (await fetch(u, { cache: "no-store" })).json();
    try {
      const [m, h, l] = await Promise.all([get("/api/outbox"), get("/api/health"), get("/api/log")]);
      setMails(m);
      setHealth(h);
      setLog(l);
    } catch {
      /* a failed refresh keeps what is on screen and tries again in 3 seconds */
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/upload", { method: "POST", body: new FormData(e.currentTarget) });
    setResult(await res.json());
    setBusy(false);
    refresh();
  }

  async function simulate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setReplying(true);
    setNote("Reading the reply...");
    try {
      const res = await fetch("/api/inbound", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: f.get("from"), subject: `Re: [${f.get("invite")}] Collaboration offer`, text: f.get("text") }),
      });
      const r = await res.json();
      setNote(r.duplicate ? "Already handled: this message was received before." : r.handled ? "Reply processed. See the new pin below." : "No waiting invitation matched that invite ID.");
    } catch {
      setNote("Something went wrong. Please try again.");
    } finally {
      setReplying(false);
    }
    refresh();
  }

  const shown = [...mails].reverse().filter((m) => `${m.subject} ${m.to} ${m.body}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <header>
        <div className="logo"><i>G</i><span>Glowleaf</span></div>
        <input className="search" placeholder="Search emails, creators, invite IDs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search emails" />
        <button onClick={async () => { await fetch("/api/tick", { method: "POST" }); setNote("Timers checked."); refresh(); }}>Run timers</button>
      </header>

      <div className="intro">
        <h1>Lock creator deals in a day</h1>
        <p>Upload your campaign sheet. Every creator is emailed, replies are handled for you, and you get one summary.</p>
      </div>

      <main className="board">
        <section className="card">
          <h2>Start a campaign</h2>
          <p>Excel with a Creators sheet and an Invitations sheet.</p>
          <form onSubmit={upload}>
            <label className="drop">
              <b>+</b>
              <span>{file || "Choose your Excel file"}</span>
              <small>.xlsx</small>
              <input type="file" name="file" accept=".xlsx" required onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} />
            </label>
            <button className="red" disabled={busy}>{busy ? "Sending..." : "Start outreach"}</button>
          </form>
          {result?.ok && <p className="note">Started: {result.invites} invitations sent.</p>}
        </section>

        {result && !result.ok && (
          <section className="card err">
            <h2>Nothing was sent</h2>
            <p>Fix these and upload again:</p>
            <ul>{result.errors?.map((m) => <li key={m}>{m}</li>)}</ul>
          </section>
        )}

        <section className="card">
          <h2>Try a creator reply</h2>
          <p>Real creators reply by email. Type one here to see what happens.</p>
          <form onSubmit={simulate}>
            <input className="field" name="invite" placeholder="Invite ID, e.g. INV-001" required />
            <input className="field" name="from" type="email" placeholder="Creator email" required />
            <textarea className="field" name="text" rows={3} placeholder="e.g. Can you do 12000?" required />
            <div className="row"><button className="red" disabled={replying}>{replying ? "Reading..." : "Send reply"}</button></div>
          </form>
          {note && <p className="note">{note}</p>}
        </section>

        {health && (
          <section className={`card ${health.failedSends || health.aiCapReached ? "err" : ""}`}>
            <h2>Status</h2>
            <p>
              {health.waiting} invitation(s) waiting for a reply. AI replies read today: {health.aiCallsToday} of {health.aiCap}
              {health.aiCapReached ? " (limit reached: plain rules are reading replies)" : ""}. Emails waiting to retry: {health.retryQueue}. Emails that failed after 3 tries: {health.failedSends}.
            </p>
          </section>
        )}

        {log.length > 0 && (
          <section className="card">
            <h2>Why the app did that</h2>
            <ul className="steps">
              {[...log].reverse().slice(0, 8).map((l, i) => (
                <li key={l.at + l.invite + i}>
                  <b>{l.invite}</b> {l.what}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card">
          <h2>How it works</h2>
          <ol className="steps">
            <li>Each creator gets the standard fee.</li>
            <li>Asks up to their max are agreed. Above it: one counter at the max, then a polite no.</li>
            <li>Exclusivity or content reuse goes to you, never agreed by the app.</li>
            <li>No reply: one reminder, then marked no response.</li>
            <li>When everyone is settled you get one summary.</li>
          </ol>
        </section>

        {shown.map((m, i) => {
          const [k, label] = kind(m);
          return (
            <article key={m.at + m.subject + i} className={`card mail t-${k} ${open === i ? "open" : ""}`} onClick={() => setOpen(open === i ? null : i)}>
              <div className="top">{label}</div>
              <div className="in">
                <h3>{m.subject}</h3>
                <div className="to">to {m.to}</div>
                <pre>{m.body}</pre>
              </div>
            </article>
          );
        })}
        {shown.length === 0 && <div className="empty">{mails.length ? "No emails match your search." : "No emails yet. Upload a campaign and the emails appear here."}</div>}
      </main>
    </>
  );
}
