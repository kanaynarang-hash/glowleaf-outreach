"use client";
import { useCallback, useEffect, useState } from "react";

type Mail = { to: string; subject: string; body: string; at: number };

const box: React.CSSProperties = { border: "1px solid #ddd", borderRadius: 8, padding: 16, marginBottom: 20 };

export default function Home() {
  const [result, setResult] = useState<{ ok: boolean; errors?: string[]; invites?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mails, setMails] = useState<Mail[]>([]);
  const [note, setNote] = useState("");

  const refresh = useCallback(async () => setMails(await (await fetch("/api/outbox", { cache: "no-store" })).json()), []);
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
    const res = await fetch("/api/inbound", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: f.get("from"), subject: `Re: [${f.get("invite")}] Collaboration offer`, text: f.get("text") }),
    });
    const j = await res.json();
    setNote(j.handled ? "Reply processed." : "No waiting invitation matched that invite ID.");
    refresh();
  }

  async function tick() {
    await fetch("/api/tick", { method: "POST" });
    setNote("Timers checked: reminders and no-response marks are done for anything overdue.");
    refresh();
  }

  return (
    <main>
      <h1>Glowleaf creator outreach</h1>
      <p>Upload the campaign Excel (sheets: Creators and Invitations). Each creator is emailed an offer, their replies are handled automatically, and the manager gets one summary when every creator is settled.</p>

      <section style={box}>
        <h2>1. Start a campaign</h2>
        <form onSubmit={upload}>
          <input type="file" name="file" accept=".xlsx" required /> <button disabled={busy}>{busy ? "Sending..." : "Start outreach"}</button>
        </form>
        {result?.ok && <p>Started: {result.invites} invitations sent.</p>}
        {result && !result.ok && (
          <div>
            <p><b>Nothing was sent to creators.</b> Please fix these problems and upload again:</p>
            <ul>{result.errors?.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
      </section>

      <section style={box}>
        <h2>2. Try a creator reply</h2>
        <p style={{ fontSize: 14 }}>Real creators reply by email. Here you can type a reply on their behalf to see what the app does.</p>
        <form onSubmit={simulate} style={{ display: "grid", gap: 8 }}>
          <input name="invite" placeholder="Invite ID, e.g. INV-001" required />
          <input name="from" type="email" placeholder="Creator email" required />
          <textarea name="text" placeholder="Creator reply, e.g. Can you do 12000?" required rows={3} />
          <span><button>Send reply</button> <button type="button" onClick={tick}>Run timers now</button></span>
        </form>
        {note && <p><i>{note}</i></p>}
      </section>

      <section style={box}>
        <h2>3. Emails sent</h2>
        {mails.length === 0 && <p>Nothing sent yet.</p>}
        {[...mails].reverse().map((m, i) => (
          <details key={i} style={{ marginBottom: 8 }}>
            <summary><b>{m.subject}</b> <span style={{ color: "#666" }}>to {m.to}</span></summary>
            <pre style={{ whiteSpace: "pre-wrap", background: "#f6f6f6", padding: 10, borderRadius: 6 }}>{m.body}</pre>
          </details>
        ))}
      </section>
    </main>
  );
}
