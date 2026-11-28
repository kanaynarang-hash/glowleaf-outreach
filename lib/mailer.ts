import type { Mail } from "./emails";

// MAIL_ALLOW is a comma-separated safe-list. When set, real emails go only to those addresses; everyone else is just logged.
export const allowed = (to: string, list: string | undefined) =>
  !list?.trim() || list.split(",").some((a) => a.trim().toLowerCase() === to.trim().toLowerCase());

// Sends through Resend when RESEND_API_KEY and MAIL_FROM are set; otherwise only logs (dry run).
export async function send(m: Mail): Promise<void> {
  const { RESEND_API_KEY: key, MAIL_FROM: from, MAIL_ALLOW: list } = process.env;
  if (!key || !from) return console.log(`[dry-run] to=${m.to} subject=${m.subject}`);
  if (!allowed(m.to, list)) return console.log(`[not on safe-list, not sent] to=${m.to} subject=${m.subject}`);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.body }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
