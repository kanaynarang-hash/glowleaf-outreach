import { createHmac, timingSafeEqual } from "node:crypto";

type SvixHeaders = { id?: string | null; timestamp?: string | null; signature?: string | null };

// Resend signs its webhooks with Svix: HMAC-SHA256 over "id.timestamp.body", key = the base64 part of the whsec_ secret.
export function verifySvix(payload: string, h: SvixHeaders, secret: string, nowSec = Date.now() / 1000): boolean {
  if (!h.id || !h.timestamp || !h.signature || Math.abs(nowSec - Number(h.timestamp)) > 300) return false;
  const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${h.id}.${h.timestamp}.${payload}`).digest();
  return h.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    const got = Buffer.from(sig ?? "", "base64");
    return version === "v1" && got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export type Received = { from: string; subject: string; text?: string | null; html?: string | null; message_id?: string };
type Reply = { from: string; subject: string; text: string; messageId?: string };

const htmlToText = (html: string) =>
  html.replace(/<(br|\/p|\/div)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

// A reply arrives as an "email.received" webhook that holds no text, so the text is fetched, then handled like POST /api/inbound.
// A 5xx answer makes Resend send the webhook again; the message id keeps a retry from being handled twice.
export async function handleInbound(
  req: { body: string; headers: SvixHeaders },
  deps: { secret?: string; fetchEmail: (id: string) => Promise<Received>; handleReply: (m: Reply) => Promise<unknown>; nowSec?: number },
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!deps.secret) return { status: 500, body: { ok: false, error: "Webhook secret is not set." } };
  if (!verifySvix(req.body, req.headers, deps.secret, deps.nowSec)) return { status: 400, body: { ok: false, error: "Bad signature." } };
  let event: { type?: string; data?: { email_id?: string; message_id?: string } };
  try {
    event = JSON.parse(req.body);
  } catch {
    return { status: 400, body: { ok: false, error: "Not JSON." } };
  }
  if (event.type !== "email.received" || !event.data?.email_id) return { status: 200, body: { ok: true, ignored: true } };
  let email: Received;
  try {
    email = await deps.fetchEmail(event.data.email_id);
  } catch (err) {
    console.error("could not fetch received email", event.data.email_id, err);
    return { status: 502, body: { ok: false, error: "Could not fetch the email." } };
  }
  const text = email.text ?? (email.html ? htmlToText(email.html) : "");
  const r = await deps.handleReply({ from: email.from, subject: email.subject, text, messageId: email.message_id ?? event.data.message_id });
  return { status: 200, body: { ok: true, ...(r as object) } };
}
