import type { Mail } from "./emails";

// Sends through Resend when RESEND_API_KEY and MAIL_FROM are set; otherwise only logs (dry run).
export async function send(m: Mail): Promise<void> {
  const { RESEND_API_KEY: key, MAIL_FROM: from } = process.env;
  if (!key || !from) return console.log(`[dry-run] to=${m.to} subject=${m.subject}`);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.body }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
