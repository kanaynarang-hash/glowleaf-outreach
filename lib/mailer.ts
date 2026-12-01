import type { Mail } from "./emails";

// Optional MAIL_ALLOW safe-list (leave it unset in production: the emails go to whatever addresses the uploaded Excel holds).
// When set, real emails go only to those addresses; everyone else is just logged.
// An entry like "@mesaschool.co" allows everyone at that domain and its sub-domains.
export const allowed = (to: string, list: string | undefined) => {
  if (!list?.trim()) return true;
  const addr = to.trim().toLowerCase();
  return list.split(",").some((e) => {
    const entry = e.trim().toLowerCase();
    if (!entry.startsWith("@")) return entry === addr;
    const host = addr.slice(addr.lastIndexOf("@") + 1);
    return host === entry.slice(1) || host.endsWith(`.${entry.slice(1)}`);
  });
};

// Sends through Resend when RESEND_API_KEY and MAIL_FROM are set; otherwise only logs (dry run).
export async function send(m: Mail): Promise<void> {
  const { RESEND_API_KEY: key, MAIL_FROM: from, MAIL_ALLOW: list, MAIL_REPLY_TO: replyTo } = process.env;
  if (!key || !from) return console.log(`[dry-run] to=${m.to} subject=${m.subject}`);
  if (!allowed(m.to, list)) return console.log(`[not on safe-list, not sent] to=${m.to} subject=${m.subject}`);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.body, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
