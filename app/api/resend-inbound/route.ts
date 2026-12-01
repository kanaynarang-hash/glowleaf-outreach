import { handleInbound } from "@/lib/inbound";
import { engine } from "@/lib/instance";

// Resend calls this when an email arrives at our domain (a creator's or manager's reply).
export async function POST(req: Request) {
  const r = await handleInbound(
    { body: await req.text(), headers: { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") } },
    {
      secret: process.env.RESEND_WEBHOOK_SECRET,
      fetchEmail: async (id) => {
        const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${process.env.RESEND_INBOUND_KEY}` } });
        if (!res.ok) throw new Error(`Resend ${res.status}`);
        return res.json();
      },
      handleReply: async (m) => (await engine.tick(), engine.handleReply(m)), // run any overdue timers first, like /api/inbound
    },
  );
  return Response.json(r.body, { status: r.status });
}
